// A box process for the kill-resume test: the Loader composition (scripted model, a tools service, `durable` with a server on
// a free port) in its own process, so the test can kill -9 it in the middle of a tool call and start another on the same folder.
//   node box-child.mjs run|resume <dir> <effects log>
// It imports the sources through Node's type stripping, so it needs no build.
import { appendFileSync } from "node:fs";
import { Context } from "@deepseek-ai/cordis";

const [, , kind, dir, effectsPath] = process.argv;
const { durable } = await import("../../src/plugin/index.ts");
const { createModels, fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } = await import("../../src/model/index.ts");

const effect = (text) => appendFileSync(effectsPath, `pid=${process.pid} ${text}\n`);

const tools = {
	write_note: {
		description: "Writes a note (a side effect).",
		parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
		run: (input) => (effect(`EFFECT write_note ${input.text}`), "note written"),
	},
	slow_step: {
		description: "A slow step with an external side effect.",
		parameters: { type: "object", properties: { label: { type: "string" } }, required: ["label"] },
		run: async (input, options) => {
			effect(`EFFECT slow_step START ${input.label}`);
			await new Promise((resolve, reject) => {
				const timer = setTimeout(resolve, 60_000);
				options?.signal?.addEventListener("abort", () => (clearTimeout(timer), reject(new Error("aborted"))), { once: true });
			});
			effect(`EFFECT slow_step END ${input.label}`);
			return "slow step done";
		},
	},
};
const port = {
	list: () => Object.entries(tools).map(([name, tool]) => ({ name, description: tool.description, parameters: tool.parameters })),
	call: (name, input, options) => Promise.resolve(tools[name].run(input, options)),
};

const faux = fauxProvider();
const lastResult = (request) => request.messages.filter((m) => m.role === "toolResult").at(-1);
faux.setResponses(
	kind === "run"
		? [
				fauxAssistantMessage([fauxToolCall("write_note", { text: "bill-import-start" }, { id: "n1" })], { stopReason: "toolUse" }),
				fauxAssistantMessage([fauxToolCall("slow_step", { label: "categorise" }, { id: "s1" })], { stopReason: "toolUse" }),
				fauxAssistantMessage([fauxText("FINISHED")]),
			]
		: [
				(request) => {
					effect(`MODEL saw: ${JSON.stringify(lastResult(request)?.content?.map((c) => c.text).join("") ?? "")}`);
					return fauxAssistantMessage([fauxText("FINISHED")]);
				},
			],
);
const models = createModels();
models.setProvider(faux.provider);

const root = new Context();
await root.plugin({ name: "child-models", apply: (ctx) => void ctx.provide("durableModels", models) }).await();
await root.plugin({ name: "child-tools", apply: (ctx) => void ctx.provide("tools", port) }).await();
await root.plugin(durable, { dir, model: { provider: "faux", modelId: "faux-1" }, server: { port: 0 } }).await();
console.log(`PORT ${root.durable.address.port}`);
setInterval(() => {}, 1000);
