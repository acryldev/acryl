import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Context } from "@deepseek-ai/cordis";
import { createModels, type FauxProviderHandle, fauxProvider, type Models } from "../../src/model/index.ts";
import { type DurableConfigInput, type DurableService, durable } from "../../src/plugin/index.ts";
import type { ToolsPort } from "../../src/plugin/tools.ts";

/** A scripted model, as the `durableModels` service. */
export function fauxModels(): { faux: FauxProviderHandle; models: Models; plugin: { name: string; apply(ctx: Context): void } } {
	const faux = fauxProvider();
	const models = createModels();
	models.setProvider(faux.provider);
	return { faux, models, plugin: { name: "test-models", apply: (ctx) => void ctx.provide("durableModels", models) } };
}

export interface TestTool {
	readonly description: string;
	readonly parameters?: Record<string, unknown>;
	run(input: unknown, options?: { signal?: AbortSignal }): unknown | Promise<unknown>;
}

/** The app's `tools` registry as a Cordis service: the shape the bridge reads. */
export function toolsService(tools: Record<string, TestTool> = {}): { port: ToolsPort; plugin: { name: string; apply(ctx: Context): void } } {
	const port: ToolsPort = {
		list: () => Object.entries(tools).map(([name, tool]) => ({ name, description: tool.description, ...(tool.parameters ? { parameters: tool.parameters } : {}) })),
		call: async (name, input, options) => {
			const tool = tools[name];
			if (tool === undefined) throw new Error(`unknown tool "${name}"`);
			return await tool.run(input, options);
		},
	};
	return { port, plugin: { name: "test-tools", apply: (ctx) => void ctx.provide("tools", port) } };
}

export const tempDir = (): string => mkdtempSync(join(tmpdir(), "durable-plugin-"));

export interface Booted {
	readonly root: Context;
	readonly dir: string;
	/** The service of the fiber that is active now (a provider swap replaces it). */
	readonly service: DurableService;
	readonly modelsFiber: { dispose(): Promise<void> };
	readonly durableFiber: { state: number; await(): Promise<unknown> };
	url(path: string): string;
	stop(): Promise<void>;
}

export const FAUX_MODEL = { provider: "faux", modelId: "faux-1" };

/** Mount the scripted model, optional tools and `durable` with a server on a free port, as a Loader would. */
export async function boot(options: {
	models: { plugin: { name: string; apply(ctx: Context): void } };
	tools?: { plugin: { name: string; apply(ctx: Context): void } };
	dir?: string;
	config?: Partial<DurableConfigInput>;
}): Promise<Booted> {
	const dir = options.dir ?? tempDir();
	const root = new Context();
	const fibers = [root.plugin(options.models.plugin)];
	if (options.tools) fibers.push(root.plugin(options.tools.plugin));
	fibers.push(root.plugin(durable, { dir, model: FAUX_MODEL, server: { port: 0 }, ...options.config }));
	for (const fiber of fibers) await fiber.await();
	return {
		root,
		dir,
		get service() {
			return root.durable;
		},
		modelsFiber: fibers[0]!,
		durableFiber: fibers.at(-1)!,
		url: (path) => `http://127.0.0.1:${root.durable.address?.port}${path}`,
		async stop() {
			for (const fiber of [...fibers].reverse()) await fiber.dispose();
			if (options.dir === undefined) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 });
		},
	};
}

/** A server-sent event stream: collects `entry` and `presence` events, and waits for one. */
export async function sse(url: string, headers: Record<string, string> = {}) {
	const abort = new AbortController();
	const response = await fetch(url, { headers, signal: abort.signal });
	if (!response.ok) throw new Error(`${url}: ${response.status} ${await response.text()}`);
	const events: Array<{ event: string; id?: string; data: unknown; at: number }> = [];
	const waiters: Array<() => void> = [];
	const reader = response.body!.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	const done = (async () => {
		try {
			for (;;) {
				const { value, done } = await reader.read();
				if (done) return;
				buffer += decoder.decode(value, { stream: true });
				for (let at = buffer.indexOf("\n\n"); at >= 0; at = buffer.indexOf("\n\n")) {
					const frame = buffer.slice(0, at);
					buffer = buffer.slice(at + 2);
					if (frame.startsWith(":")) continue;
					const field = (name: string) => frame.split("\n").find((line) => line.startsWith(`${name}: `))?.slice(name.length + 2);
					events.push({ event: field("event") ?? "message", ...(field("id") === undefined ? {} : { id: field("id")! }), data: JSON.parse(field("data") ?? "null"), at: Date.now() });
					for (const waiter of waiters.splice(0)) waiter();
				}
			}
		} catch {
			// aborted
		}
	})();
	return {
		events,
		entries: () => events.filter((e) => e.event === "entry").map((e) => e.data as { id: number; kind: string; data?: any; model?: any[] }),
		async waitFor(predicate: () => boolean, ms = 5000): Promise<void> {
			const deadline = Date.now() + ms;
			while (!predicate()) {
				if (Date.now() > deadline) throw new Error(`timed out waiting; saw ${JSON.stringify(events.map((e) => e.event + (e.id ?? "")))}`);
				await new Promise<void>((resolve) => {
					waiters.push(resolve);
					setTimeout(resolve, 50);
				});
			}
		},
		close: async () => {
			abort.abort();
			await done;
		},
	};
}

export const post = (url: string, body: unknown) =>
	fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const gate = () => {
	let open!: () => void;
	const opened = new Promise<void>((resolve) => (open = resolve));
	return { opened, open };
};
