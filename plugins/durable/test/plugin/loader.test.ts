import { createServer } from "node:http";
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Context } from "@deepseek-ai/cordis";
import { getCurrentTools } from "../../src/model/utils/transcript.ts";
import { afterEach, describe, expect, test } from "vitest";
import { acquireWriterLock, durable, durableModels } from "../../src/plugin/index.ts";
import { fauxAssistantMessage, fauxText } from "../../src/model/index.ts";
import { boot, fauxModels, FAUX_MODEL, post, sse, type TestTool, tempDir, toolsService } from "./support.ts";

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
	for (const step of cleanup.splice(0).reverse()) await step();
});

// Cordis' FiberState is a const enum, which a test transform does not carry: PENDING and ACTIVE by their declared order.
const PENDING = 0;
const ACTIVE = 2;

const resources = () => process.getActiveResourcesInfo().filter((name) => name === "Timeout" || name === "TCPServerWrap" || name === "TCPSocketWrap");

describe("Loader activation", () => {
	test("durable waits (PENDING) for durableModels, activates when it appears, and says nothing is listening until then", async () => {
		const dir = tempDir();
		cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
		const root = new Context();
		const fiber = root.plugin(durable, { dir, model: FAUX_MODEL, server: { port: 0 } });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(fiber.state).toBe(PENDING);
		expect(root.get("durable")).toBeUndefined();

		const models = fauxModels();
		const provider = root.plugin(models.plugin);
		await provider.await();
		await fiber.await();
		expect(fiber.state).toBe(ACTIVE);
		expect(root.durable.address?.port).toBeGreaterThan(0);
		cleanup.push(() => fiber.dispose());
		cleanup.push(() => provider.dispose());
	});

	test("replacing the model provider unloads durable and activates it again on the new one: no second listener, locks released", async () => {
		const first = fauxModels();
		const booted = await boot({ models: first });
		cleanup.push(() => booted.stop());
		const before = booted.service;
		first.faux.setResponses([fauxAssistantMessage([fauxText("from the first provider")])]);
		const answered = await post(booted.url("/sessions/s1/submit"), { content: "hello", wait: true });
		expect(answered.status).toBe(200);

		// Swap the provider: dispose it (durable goes PENDING), mount another one.
		const { durableFiber, modelsFiber } = booted;
		await modelsFiber.dispose();
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(durableFiber.state).toBe(PENDING);
		expect(before.address === undefined || before.address.port > 0).toBe(true);
		await expect(fetch(`http://127.0.0.1:${before.address?.port ?? 1}/sessions/s1`)).rejects.toThrow();

		const second = fauxModels();
		second.faux.setResponses([fauxAssistantMessage([fauxText("from the second provider")])]);
		await booted.root.plugin(second.plugin).await();
		await durableFiber.await();
		expect(durableFiber.state).toBe(ACTIVE);
		expect(booted.root.durable).not.toBe(before);
		// The session survived the swap (same file, same transcript) and the new provider answers the next input.
		const again = await post(booted.url("/sessions/s1/submit"), { content: "hello again", wait: true });
		expect(again.status).toBe(200);
		const entries = (await (await fetch(booted.url("/sessions/s1/entries"))).json()) as { entries: Array<{ kind: string; model?: Array<{ content: unknown }> }> };
		const text = JSON.stringify(entries.entries);
		expect(text).toContain("from the first provider");
		expect(text).toContain("from the second provider");
	});

	test("disposal closes the listener, every session and the writer locks, and leaves no timer or socket", async () => {
		const baseline = resources();
		const models = fauxModels();
		const booted = await boot({ models });
		const port = booted.service.address!.port;
		models.faux.setResponses([fauxAssistantMessage([fauxText("ok")])]);
		await post(booted.url("/sessions/s1/submit"), { content: "hi", wait: true });
		const stream = await sse(booted.url("/sessions/s1/watch?viewer=ana"));
		await stream.waitFor(() => stream.entries().length > 0);
		expect(() => acquireWriterLock(join(booted.dir, "s1.sqlite"))).toThrow(/already has a writer/);

		await booted.stop();
		await stream.close();
		await expect(fetch(`http://127.0.0.1:${port}/sessions/s1`)).rejects.toThrow();
		// the writer lock is free again (a new process could open the session for writing)
		acquireWriterLock(join(booted.dir, "s1.sqlite")).release();
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(resources().length).toBeLessThanOrEqual(baseline.length);
		rmSync(booted.dir, { recursive: true, force: true });
	});

	test("repeated mount and unmount leaves one listener at a time and no leak", async () => {
		const baseline = resources();
		const dir = tempDir();
		cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
		for (let round = 0; round < 5; round++) {
			const models = fauxModels();
			const booted = await boot({ models, dir });
			expect((await fetch(booted.url("/sessions/s1"))).status).toBe(200);
			await booted.stop();
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(resources().length).toBeLessThanOrEqual(baseline.length);
	});

	test("a config that is not valid is refused with every problem named, before anything opens", async () => {
		const models = fauxModels();
		const root = new Context();
		await root.plugin(models.plugin).await();
		await expect(root.plugin(durable, { dir: "", maxRetries: -1, server: { port: 99999 } } as never).await()).rejects.toThrow(/dir|maxRetries|port/);
	});

	test("tools of the app's registry reach the model, and a tool added after activation is offered at the next input", async () => {
		const models = fauxModels();
		const registry: Record<string, TestTool> = { echo: { description: "Echoes.", run: (input) => `echo:${JSON.stringify(input)}` } };
		const tools = toolsService(registry);
		const booted = await boot({ models, tools });
		cleanup.push(() => booted.stop());
		const seen: string[][] = [];
		models.faux.setResponses([
			(request) => {
				seen.push(getCurrentTools(request.messages).map((tool) => tool.name));
				return fauxAssistantMessage([{ type: "toolCall", id: "c1", name: "echo", arguments: { a: 1 } }], { stopReason: "toolUse" });
			},
			fauxAssistantMessage([fauxText("done")]),
			(request) => {
				seen.push(getCurrentTools(request.messages).map((tool) => tool.name));
				return fauxAssistantMessage([fauxText("done again")]);
			},
		]);
		expect((await post(booted.url("/sessions/s1/submit"), { content: "go", wait: true })).status).toBe(200);
		const entries = JSON.stringify(((await (await fetch(booted.url("/sessions/s1/entries"))).json()) as { entries: unknown[] }).entries);
		expect(entries).toContain('echo:{\\"a\\":1}');
		expect(seen[0]).toEqual(["echo"]);
		// A tool registered after activation is offered to the next input without reopening anything.
		registry.shout = { description: "Shouts.", run: () => "SHOUT" };
		expect((await post(booted.url("/sessions/s1/submit"), { content: "again", wait: true })).status).toBe(200);
		expect(seen[1]).toEqual(["echo", "shout"]);
	});

	test("config `tools` names the service that offers the tools: another service is read, `tools` is not", async () => {
		const models = fauxModels();
		const dsh = toolsService({ dshOnly: { description: "Not ours.", run: () => "no" } });
		const mine = toolsService({ echo: { description: "Echoes.", run: (input) => `echo:${JSON.stringify(input)}` } });
		const seen: string[][] = [];
		models.faux.setResponses([
			(request) => {
				seen.push(getCurrentTools(request.messages).map((tool) => tool.name));
				return fauxAssistantMessage([fauxText("done")]);
			},
		]);
		const dir = tempDir();
		const root = new Context();
		cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
		const fibers = [
			root.plugin(models.plugin),
			root.plugin(dsh.plugin),
			root.plugin({ name: "durable-tools-provider", apply: (ctx: Context) => void ctx.provide("durableTools", mine.port) } as never, undefined as never),
			root.plugin(durable, { dir, model: FAUX_MODEL, server: { port: 0 }, tools: "durableTools" }),
		];
		for (const fiber of fibers) await fiber.await();
		cleanup.push(async () => { for (const fiber of [...fibers].reverse()) await fiber.dispose(); });
		const base = `http://127.0.0.1:${root.durable.address!.port}`;
		expect((await post(`${base}/sessions/s1/submit`, { content: "go", wait: true })).status).toBe(200);
		expect(seen[0]).toEqual(["echo"]);
	});

	test("a service that is not a tool port (no list and call) is refused with a warning: the chat still works, no tool is offered", async () => {
		const models = fauxModels();
		const seen: string[][] = [];
		models.faux.setResponses([
			(request) => {
				seen.push(getCurrentTools(request.messages).map((tool) => tool.name));
				return fauxAssistantMessage([fauxText("done")]);
			},
		]);
		const dir = tempDir();
		const root = new Context();
		cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
		const fibers = [
			root.plugin(models.plugin),
			// The shape of DSH's own registry: schemas() and execute(), no list() and call().
			root.plugin({ name: "dsh-tools", apply: (ctx: Context) => void ctx.provide("tools", { schemas: () => [], execute: async () => ({}) }) } as never, undefined as never),
			root.plugin(durable, { dir, model: FAUX_MODEL, server: { port: 0 } }),
		];
		for (const fiber of fibers) await fiber.await();
		cleanup.push(async () => { for (const fiber of [...fibers].reverse()) await fiber.dispose(); });
		const base = `http://127.0.0.1:${root.durable.address!.port}`;
		expect((await post(`${base}/sessions/s1/submit`, { content: "go", wait: true })).status).toBe(200);
		expect(seen[0]).toEqual([]);
	});

	test("config `tools` must be a service name", async () => {
		const models = fauxModels();
		const root = new Context();
		await root.plugin(models.plugin).await();
		await expect(root.plugin(durable, { dir: tempDir(), tools: "" } as never).await()).rejects.toThrow(/tools/);
	});

	test("the model key comes from config, reaches the endpoint, and is never written to a session file", async () => {
		const seen: string[] = [];
		const endpoint = createServer((req, res) => {
			seen.push(String(req.headers.authorization));
			req.resume();
			res.writeHead(200, { "content-type": "text/event-stream" });
			res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: "pong" } }] })}\n\n`);
			res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 } })}\n\n`);
			res.end("data: [DONE]\n\n");
		});
		await new Promise<void>((resolve) => endpoint.listen(0, "127.0.0.1", resolve));
		cleanup.push(() => new Promise<void>((resolve) => (endpoint.close(() => resolve()), endpoint.closeAllConnections())));
		const port = (endpoint.address() as { port: number }).port;
		const dir = tempDir();
		cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
		const root = new Context();
		const key = "sk-test-SECRET-0123456789";
		const models = root.plugin(durableModels, { apiKey: key, baseUrl: `http://127.0.0.1:${port}/v1` });
		const service = root.plugin(durable, { dir, server: { port: 0 } });
		await models.await();
		await service.await();
		const base = `http://127.0.0.1:${root.durable.address!.port}`;
		const result = await post(`${base}/sessions/s1/submit`, { content: "ping", wait: true });
		expect(await result.json()).toMatchObject({ status: "done" });
		expect(seen).toEqual([`Bearer ${key}`]);
		await service.dispose();
		await models.dispose();
		for (const name of readdirSync(dir)) expect(readFileSync(join(dir, name)).includes(key), name).toBe(false);
	});
});
