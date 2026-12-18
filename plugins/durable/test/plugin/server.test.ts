import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { BACKGROUND_CONTEXT } from "../../src/kernel/context/index.ts";
import { createRegistry, Harness } from "../../src/index.ts";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "../../src/model/index.ts";
import { openNodeSqliteStorage } from "../../src/storage/sqlite/node.ts";
import { Durable, WriterLocked } from "../../src/plugin/index.ts";
import { boot, fauxModels, gate, post, sse, toolsService } from "./support.ts";

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
	for (const step of cleanup.splice(0).reverse()) await step();
});

type Entry = { id: number; kind: string; data?: { author?: string; by?: string; text?: string }; model?: Array<{ role: string; content: unknown }> };
const entriesOf = async (booted: { url(p: string): string }, id = "s1"): Promise<Entry[]> =>
	((await (await fetch(booted.url(`/sessions/${id}/entries`))).json()) as { entries: Entry[] }).entries;
const assistantTexts = (entries: Entry[]): string[] =>
	entries.filter((e) => e.kind === "pi.assistant").flatMap((e) => (e.model ?? []).flatMap((m) => (Array.isArray(m.content) ? m.content : []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text)));
const until = async (condition: () => boolean | Promise<boolean>, ms = 5000): Promise<void> => {
	const deadline = Date.now() + ms;
	while (!(await condition())) {
		if (Date.now() > deadline) throw new Error("timed out");
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

/** A tool that holds until `release()` or the run is aborted, and says it started. */
function holdingTool() {
	const released = gate();
	const state = { started: 0, aborted: false };
	return {
		state,
		release: released.open,
		tool: {
			description: "Holds until released.",
			async run(_input: unknown, options?: { signal?: AbortSignal }) {
				state.started++;
				options?.signal?.addEventListener("abort", () => (state.aborted = true), { once: true });
				await Promise.race([
					released.opened,
					new Promise((_, reject) => options?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true })),
				]);
				return "held and released";
			},
		},
	};
}

describe("session server", () => {
	test("submit is idempotent: the same requestId is one input and one run", async () => {
		const models = fauxModels();
		const booted = await boot({ models });
		cleanup.push(() => booted.stop());
		models.faux.setResponses([fauxAssistantMessage([fauxText("answered once")])]);
		const body = { requestId: "req-1", content: "hello", sender: { id: "ana" } };
		const first = (await (await post(booted.url("/sessions/s1/submit"), { ...body, wait: true })).json()) as { submissionId: number; status: string };
		const again = (await (await post(booted.url("/sessions/s1/submit"), { ...body, content: "different words", wait: true })).json()) as { submissionId: number };
		expect(first.status).toBe("done");
		expect(again.submissionId).toBe(first.submissionId);
		const entries = await entriesOf(booted);
		expect(entries.filter((e) => e.kind === "chat.mention")).toHaveLength(1);
		expect(assistantTexts(entries)).toEqual(["answered once"]);
		expect(models.faux.getPendingResponseCount()).toBe(0);
	});

	test("inputs queue in arrival order with their senders, and each starts its own run", async () => {
		const models = fauxModels();
		const hold = holdingTool();
		const booted = await boot({ models, tools: toolsService({ hold: hold.tool }) });
		cleanup.push(() => booted.stop());
		models.faux.setResponses([
			fauxAssistantMessage([fauxToolCall("hold", {}, { id: "h1" })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("A done")]),
			fauxAssistantMessage([fauxText("B done")]),
			fauxAssistantMessage([fauxText("C done")]),
		]);
		const submit = (sender: { id: string; kind?: string }, content: string, extra: object = {}) => post(booted.url("/sessions/s1/submit"), { sender, content, ...extra });
		expect((await submit({ id: "ana" }, "start")).status).toBe(202);
		await until(() => hold.state.started === 1);
		expect((await submit({ id: "ben" }, "second")).status).toBe(202);
		expect((await submit({ id: "claude-code", kind: "agent" }, "third")).status).toBe(202);
		const inbox = (await (await fetch(booted.url("/sessions/s1/inbox"))).json()) as { items: Array<{ id: number; mode: string; sender: string }> };
		expect(inbox.items.map((item) => [item.sender, item.mode])).toEqual([["ben", "followUp"], ["claude-code", "followUp"]]);
		expect(inbox.items[0]!.id).toBeLessThan(inbox.items[1]!.id);
		const status = (await (await fetch(booted.url("/sessions/s1"))).json()) as { running: boolean; queued: number };
		expect(status).toMatchObject({ running: true, queued: 2 });

		hold.release();
		await until(async () => assistantTexts(await entriesOf(booted)).length === 3);
		const entries = await entriesOf(booted);
		expect(entries.filter((e) => e.kind === "chat.mention").map((e) => e.data?.author)).toEqual(["ana", "ben", "claude-code"]);
		expect(assistantTexts(entries)).toEqual(["A done", "B done", "C done"]);
		expect(((await (await fetch(booted.url("/sessions/s1/inbox"))).json()) as { items: unknown[] }).items).toEqual([]);
	});

	test("whenBusy reject refuses an input while a run is going and queues nothing", async () => {
		const models = fauxModels();
		const hold = holdingTool();
		const booted = await boot({ models, tools: toolsService({ hold: hold.tool }) });
		cleanup.push(() => booted.stop());
		models.faux.setResponses([fauxAssistantMessage([fauxToolCall("hold", {}, { id: "h1" })], { stopReason: "toolUse" }), fauxAssistantMessage([fauxText("done")])]);
		await post(booted.url("/sessions/s1/submit"), { content: "start" });
		await until(() => hold.state.started === 1);
		const refused = await post(booted.url("/sessions/s1/submit"), { content: "now?", whenBusy: "reject" });
		expect(refused.status).toBe(409);
		expect(await refused.json()).toMatchObject({ error: "busy" });
		expect(((await (await fetch(booted.url("/sessions/s1/inbox"))).json()) as { items: unknown[] }).items).toEqual([]);
		hold.release();
		await until(async () => assistantTexts(await entriesOf(booted)).length === 1);
	});

	test("watch from a cursor shows a committed entry within a second, with presence, and resumes from Last-Event-ID", async () => {
		const models = fauxModels();
		const booted = await boot({ models });
		cleanup.push(() => booted.stop());
		models.faux.setResponses([fauxAssistantMessage([fauxText("first answer")]), fauxAssistantMessage([fauxText("second answer")])]);
		const ana = await sse(booted.url("/sessions/s1/watch?viewer=ana&label=Ana"));
		cleanup.push(() => ana.close());
		await ana.waitFor(() => ana.events.some((e) => e.event === "presence"));

		const sentAt = Date.now();
		await post(booted.url("/sessions/s1/submit"), { content: "hi", sender: { id: "ana" } });
		await ana.waitFor(() => ana.entries().some((e) => e.kind === "chat.mention"));
		const seenAt = ana.events.find((e) => e.event === "entry")!.at;
		expect(seenAt - sentAt).toBeLessThan(1000);
		await ana.waitFor(() => assistantTextsOf(ana.entries()).includes("first answer"));

		// a second viewer: presence is announced to both
		const ben = await sse(booted.url("/sessions/s1/watch?viewer=ben"));
		cleanup.push(() => ben.close());
		const viewersOf = (stream: typeof ana) => (stream.events.filter((e) => e.event === "presence").at(-1)?.data ?? []) as Array<{ viewer: string }>;
		await ana.waitFor(() => viewersOf(ana).map((v) => v.viewer).sort().join() === "ana,ben");
		// a new viewer starts at the cursor it gives: Last-Event-ID is the last entry it had
		const lastSeen = ana.entries().at(-1)!.id;
		const resumed = await sse(booted.url("/sessions/s1/watch?viewer=carl"), { "last-event-id": String(lastSeen) });
		cleanup.push(() => resumed.close());
		await post(booted.url("/sessions/s1/submit"), { content: "more", sender: { id: "ben" } });
		await resumed.waitFor(() => assistantTextsOf(resumed.entries()).includes("second answer"));
		expect(Math.min(...resumed.entries().map((e) => e.id))).toBeGreaterThan(lastSeen);
		// presence drops when a stream closes
		await ben.close();
		await ana.waitFor(() => viewersOf(ana).map((v) => v.viewer).sort().join() === "ana,carl");
	});

	test("abort records who stopped the run before stopping it, ends the run, withdraws the queue and signals the tool", async () => {
		const models = fauxModels();
		const hold = holdingTool();
		const booted = await boot({ models, tools: toolsService({ hold: hold.tool }) });
		cleanup.push(() => booted.stop());
		models.faux.setResponses([fauxAssistantMessage([fauxToolCall("hold", {}, { id: "h1" })], { stopReason: "toolUse" })]);
		await post(booted.url("/sessions/s1/submit"), { content: "start", sender: { id: "ana" } });
		await until(() => hold.state.started === 1);
		await post(booted.url("/sessions/s1/submit"), { content: "queued behind", sender: { id: "ana" } });
		const stopped = await post(booted.url("/sessions/s1/abort"), { actor: { id: "ben" } });
		expect(await stopped.json()).toEqual({ stoppedBy: "ben" });
		expect(hold.state.aborted).toBe(true);
		const entries = await entriesOf(booted);
		const stop = entries.find((e) => e.kind === "app.stopped")!;
		expect(stop.data?.by).toBe("ben");
		expect(((await (await fetch(booted.url("/sessions/s1/inbox"))).json()) as { items: unknown[] }).items).toEqual([]);
		expect(await (await fetch(booted.url("/sessions/s1"))).json()).toMatchObject({ running: false, queued: 0 });
	});

	test("a bearer token is required when one is configured, and bad requests are named", async () => {
		const models = fauxModels();
		const booted = await boot({ models, config: { server: { port: 0, token: "s3cret" } } });
		cleanup.push(() => booted.stop());
		expect((await fetch(booted.url("/sessions/s1"))).status).toBe(401);
		expect((await fetch(booted.url("/sessions/s1"), { headers: { authorization: "Bearer s3cret" } })).status).toBe(200);
		const auth = { authorization: "Bearer s3cret", "content-type": "application/json" };
		const bad = (path: string, body: string) => fetch(booted.url(path), { method: "POST", headers: auth, body });
		expect(await (await bad("/sessions/s1/submit", "{")).json()).toMatchObject({ error: "bad_json" });
		expect(await (await bad("/sessions/s1/submit", "{}")).json()).toMatchObject({ error: "bad_content" });
		expect(await (await bad("/sessions/..%2Fx/submit", '{"content":"x"}')).json()).toMatchObject({ error: "bad_session_id" });
		expect((await fetch(booted.url("/nowhere"), { headers: auth })).status).toBe(404);
	});
});

const assistantTextsOf = (entries: Entry[]) => assistantTexts(entries);

describe("one writer", () => {
	test("a second writer is refused with a clear error, in this process and in another; readers are allowed", async () => {
		const models = fauxModels();
		const booted = await boot({ models });
		cleanup.push(() => booted.stop());
		models.faux.setResponses([fauxAssistantMessage([fauxText("hello")])]);
		await post(booted.url("/sessions/s1/submit"), { content: "hi", wait: true });
		const file = join(booted.dir, "s1.sqlite");

		// another Durable in this process on the same folder
		const other = new Durable({ dir: booted.dir, models: () => models.models, model: { provider: "faux", modelId: "faux-1" }, replaySafe: [], maxRetries: 3 });
		const error = await other.open("s1").catch((e: unknown) => e);
		expect(error).toBeInstanceOf(WriterLocked);
		expect((error as Error).message).toMatch(/already has a writer \(pid \d+ since .+\); open it read-only or stop the other process/);
		await other.close();

		// another process
		const lockModule = pathToFileURL(join(import.meta.dirname, "../../src/plugin/lock.ts")).href;
		const child = spawnSync(process.execPath, ["--input-type=module", "-e", `import { acquireWriterLock } from ${JSON.stringify(lockModule)}; try { acquireWriterLock(${JSON.stringify(file)}); console.log("GOT IT") } catch (e) { console.log(e.name, e.message); process.exit(3) }`], { encoding: "utf8" });
		expect(child.status).toBe(3);
		expect(child.stdout).toMatch(/^WriterLocked .*already has a writer/);

		// a reader meanwhile: a readOnly Harness opens the session file, takes no lock, and reads what the writer committed
		const storage = await openNodeSqliteStorage(file);
		const harness = await Harness.open(storage, { models: models.models, registry: createRegistry(), readOnly: true }, BACKGROUND_CONTEXT);
		const root = await harness.root(BACKGROUND_CONTEXT);
		const page = await root.entries({}, 50, undefined, BACKGROUND_CONTEXT);
		expect(page.items.length).toBeGreaterThan(0);
		await harness.close(BACKGROUND_CONTEXT);
	});

	test("over HTTP a session another process writes answers 409 writer_locked", async () => {
		const models = fauxModels();
		const dir = (await import("./support.ts")).tempDir();
		// hold the lock of s1 from a child process that stays alive
		const lockModule = pathToFileURL(join(import.meta.dirname, "../../src/plugin/lock.ts")).href;
		const { spawn } = await import("node:child_process");
		const holder = spawn(process.execPath, ["--input-type=module", "-e", `import { acquireWriterLock } from ${JSON.stringify(lockModule)}; const lock = acquireWriterLock(${JSON.stringify(join(dir, "s1.sqlite"))}); globalThis.keptLock = lock; console.log("HELD"); setInterval(() => {}, 1000)`], { stdio: ["ignore", "pipe", "inherit"] });
		cleanup.push(() => void holder.kill("SIGKILL"));
		const held = await new Promise<{ ok: boolean; why: string }>((resolve) => {
			let said = "";
			holder.stdout.on("data", (chunk) => {
				said += String(chunk);
				if (said.includes("HELD")) resolve({ ok: true, why: "" });
			});
			holder.once("exit", (code, signal) => resolve({ ok: false, why: `the holder exited (${code ?? signal}) before taking the lock: ${said.trim()}` }));
			setTimeout(() => resolve({ ok: false, why: `the holder did not take the lock within 30 s: ${said.trim()}` }), 30_000).unref();
		});
		expect(held.ok, held.why).toBe(true);
		const booted = await boot({ models, dir });
		cleanup.push(async () => {
			await booted.stop();
			(await import("node:fs")).rmSync(dir, { recursive: true, force: true });
		});
		const response = await post(booted.url("/sessions/s1/submit"), { content: "hi" });
		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({ error: "writer_locked", holder: { pid: holder.pid } });
		// killing the holder frees the lock with no stale file to clean: the next request opens the session
		holder.kill("SIGKILL");
		await new Promise((resolve) => holder.once("exit", resolve));
		models.faux.setResponses([fauxAssistantMessage([fauxText("ok")])]);
		expect((await post(booted.url("/sessions/s1/submit"), { content: "hi", wait: true })).status).toBe(200);
	});
});
