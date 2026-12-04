// The OpenAI-compatible adapter and the Models layer: ours, not upstream's (pi-ai's tests drive its SDK adapters).

import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createModels, type Models } from "../src/model/index.ts";
import { deepseekProvider } from "../src/model/providers/deepseek.ts";
import { openaiCompatibleProvider } from "../src/model/providers/openai-completions.ts";
import type { AssistantMessageEvent, Message } from "../src/model/types.ts";

interface Seen {
	headers: IncomingMessage["headers"];
	body: Record<string, any>;
}

const servers: Server[] = [];
afterEach(async () => {
	await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

/** A server that answers every POST with the given SSE data lines (or a status), recording what it was sent. */
async function serve(reply: { status?: number; lines?: string[]; hold?: boolean }): Promise<{ url: string; seen: Seen[] }> {
	const seen: Seen[] = [];
	const server = createServer((req, res) => {
		let text = "";
		req.on("data", (chunk) => {
			text += chunk;
		});
		req.on("end", () => {
			seen.push({ headers: req.headers, body: JSON.parse(text) });
			if (reply.status !== undefined && reply.status !== 200) {
				res.writeHead(reply.status, { "content-type": "application/json" });
				res.end(JSON.stringify({ error: { message: "bad key" } }));
				return;
			}
			res.writeHead(200, { "content-type": "text/event-stream" });
			if (reply.hold) return; // never finishes: the request is aborted by the client
			for (const line of reply.lines ?? []) res.write(`data: ${line}\n\n`);
			res.end();
		});
	});
	servers.push(server);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, seen };
}

const chunk = (delta: object, extra: object = {}) => JSON.stringify({ id: "r1", choices: [{ delta, ...extra }], ...extra });

function modelsFor(url: string, key = "test-key"): Models {
	const models = createModels();
	models.setProvider(
		openaiCompatibleProvider({
			id: "local",
			baseUrl: url,
			apiKey: key,
			models: [{ id: "m", contextWindow: 8000, maxTokens: 1000, cost: { input: 1, output: 2, cacheRead: 0.5, cacheWrite: 0 } }],
		}),
	);
	return models;
}

async function collect(stream: AsyncIterable<AssistantMessageEvent>): Promise<AssistantMessageEvent[]> {
	const events: AssistantMessageEvent[] = [];
	for await (const event of stream) events.push(event);
	return events;
}

const hello: Message[] = [{ role: "user", content: "hi", timestamp: 1 }];

describe("openai-compatible provider", () => {
	it("streams text, a tool call and usage, and sends the key, tools and no attribution", async () => {
		const { url, seen } = await serve({
			lines: [
				chunk({ content: "Hel" }),
				chunk({ content: "lo" }),
				chunk({ tool_calls: [{ index: 0, id: "call_1", function: { name: "write_note", arguments: '{"te' } }] }),
				chunk({ tool_calls: [{ index: 0, function: { arguments: 'xt":"a"}' } }] }),
				chunk({}, { finish_reason: "tool_calls" }),
				JSON.stringify({ id: "r1", choices: [], usage: { prompt_tokens: 1000, completion_tokens: 200, prompt_cache_hit_tokens: 400 } }),
				"[DONE]",
			],
		});
		const models = modelsFor(url);
		const model = models.getModel("local", "m")!;
		const stream = models.streamSimple(model, {
			systemPrompt: "be brief",
			messages: hello,
			tools: [{ name: "write_note", description: "writes", parameters: { type: "object", properties: { text: { type: "string" } } } }],
		});
		const events = await collect(stream);
		const message = await stream.result();

		expect(events.map((event) => event.type)).toEqual([
			"start",
			"text_start",
			"text_delta",
			"text_delta",
			"text_end",
			"toolcall_start",
			"toolcall_delta",
			"toolcall_delta",
			"toolcall_end",
			"done",
		]);
		expect(message.stopReason).toBe("toolUse");
		expect(message.content).toEqual([
			{ type: "text", text: "Hello" },
			{ type: "toolCall", id: "call_1", name: "write_note", arguments: { text: "a" } },
		]);
		// 400 of the 1000 prompt tokens were cached: 600 fresh input, priced per million tokens.
		expect(message.usage).toMatchObject({ input: 600, cacheRead: 400, output: 200, totalTokens: 1200 });
		expect(message.usage.cost.total).toBeCloseTo((600 * 1 + 200 * 2 + 400 * 0.5) / 1_000_000, 10);

		const request = seen[0]!;
		expect(request.headers.authorization).toBe("Bearer test-key");
		expect(request.headers["user-agent"]).toMatch(/^acryldev-durable\//);
		expect(Object.keys(request.headers).filter((name) => /referer|openrouter|origin/i.test(name))).toEqual([]);
		expect(request.body).toMatchObject({ model: "m", stream: true, max_tokens: 1000 });
		expect(request.body.messages).toEqual([
			{ role: "system", content: "be brief" },
			{ role: "user", content: "hi" },
		]);
		expect(request.body.tools[0].function.name).toBe("write_note");
	});

	it("replays tool results and gives an interrupted tool call a result", async () => {
		const { url, seen } = await serve({ lines: [chunk({ content: "ok" }, { finish_reason: "stop" }), "[DONE]"] });
		const models = modelsFor(url);
		const model = models.getModel("local", "m")!;
		const assistant = (id: string): Message => ({
			role: "assistant",
			content: [{ type: "toolCall", id, name: "t", arguments: { n: 1 } }],
			api: "openai-completions",
			provider: "local",
			model: "m",
			usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
			stopReason: "toolUse",
			timestamp: 2,
		});
		const result = await models.completeSimple(model, {
			messages: [
				{ role: "user", content: "go", timestamp: 1 },
				assistant("a"),
				{ role: "toolResult", toolCallId: "a", toolName: "t", content: [{ type: "text", text: "done" }], isError: false, timestamp: 3 },
				assistant("b"), // no result stored: the transcript is closed with a synthetic one
				{ role: "user", content: "next", timestamp: 4 },
			],
		});
		expect(result.stopReason).toBe("stop");
		const messages = seen[0]!.body.messages as { role: string; tool_call_id?: string; content: unknown }[];
		expect(messages.map((entry) => `${entry.role}${entry.tool_call_id ? `:${entry.tool_call_id}` : ""}`)).toEqual([
			"user",
			"assistant",
			"tool:a",
			"assistant",
			"tool:b",
			"user",
		]);
		expect(messages[4]!.content).toBe("No result provided");
	});

	it("ends the stream with an error message on an HTTP failure, an unknown provider and an abort", async () => {
		const failing = await serve({ status: 401 });
		const failed = await modelsFor(failing.url).completeSimple(modelsFor(failing.url).getModel("local", "m")!, { messages: hello });
		expect(failed.stopReason).toBe("error");
		expect(failed.errorMessage).toContain("401");
		expect(failed.errorMessage).toContain("bad key");

		const models = modelsFor(failing.url);
		const orphan = { ...models.getModel("local", "m")!, provider: "nobody" };
		const unknown = await models.completeSimple(orphan, { messages: hello });
		expect(unknown.stopReason).toBe("error");
		expect(unknown.errorMessage).toBe("Unknown provider: nobody");

		const holding = await serve({ hold: true });
		const controller = new AbortController();
		const pending = modelsFor(holding.url).completeSimple(modelsFor(holding.url).getModel("local", "m")!, { messages: hello }, { signal: controller.signal });
		setTimeout(() => controller.abort(), 50);
		expect((await pending).stopReason).toBe("aborted");
	});

	it("takes the key from the request over the provider, and from the provider's source at request time", async () => {
		const { url, seen } = await serve({ lines: [chunk({ content: "x" }, { finish_reason: "stop" }), "[DONE]"] });
		const models = createModels();
		let key: string | undefined = "from-source";
		models.setProvider(
			openaiCompatibleProvider({ id: "local", baseUrl: url, apiKey: () => key, models: [{ id: "m", contextWindow: 1, maxTokens: 1 }] }),
		);
		const model = models.getModel("local", "m")!;
		await models.completeSimple(model, { messages: hello });
		await models.completeSimple(model, { messages: hello }, { apiKey: "from-request" });
		key = undefined;
		await models.completeSimple(model, { messages: hello });
		expect(seen.map((entry) => entry.headers.authorization)).toEqual(["Bearer from-source", "Bearer from-request", undefined]);
	});
});

describe("deepseek provider", () => {
	it("serves deepseek-v4-flash at api.deepseek.com/v1 and sends the thinking toggle and replays reasoning", async () => {
		const models = createModels();
		const provider = deepseekProvider({ apiKey: "k" });
		models.setProvider(provider);
		const model = models.getModel("deepseek", "deepseek-v4-flash")!;
		expect(model.baseUrl).toBe("https://api.deepseek.com/v1");
		expect(model.reasoning).toBe(true);

		const { url, seen } = await serve({ lines: [chunk({ reasoning_content: "think" }), chunk({ content: "yes" }, { finish_reason: "stop" }), "[DONE]"] });
		const local = createModels();
		local.setProvider(deepseekProvider({ apiKey: "k", baseUrl: url }));
		const target = local.getModel("deepseek", "deepseek-v4-flash")!;
		const answered = await local.completeSimple(target, {
			messages: [
				{ role: "user", content: "q", timestamp: 1 },
				{
					role: "assistant",
					content: [
						{ type: "thinking", thinking: "earlier thought" },
						{ type: "text", text: "earlier answer" },
					],
					api: "openai-completions",
					provider: "deepseek",
					model: "deepseek-v4-flash",
					usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
					stopReason: "stop",
					timestamp: 2,
				},
				{ role: "user", content: "q2", timestamp: 3 },
			],
		});
		expect(answered.content.map((block) => block.type)).toEqual(["thinking", "text"]);
		expect(seen[0]!.body.thinking).toEqual({ type: "disabled" });
		expect(seen[0]!.body.messages[1]).toMatchObject({ role: "assistant", content: "earlier answer", reasoning_content: "earlier thought" });

		await local.completeSimple(target, { messages: hello }, { reasoning: "high" });
		expect(seen[1]!.body).toMatchObject({ thinking: { type: "enabled" }, reasoning_effort: "high" });
	});
});
