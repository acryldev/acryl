// `@acryldev/durable/plugin`: the Cordis shell of the durable engine and the session server of a box.
//
// Two plugins, composed by the Loader:
//
//   durable-models   provides `durableModels` (the engine's `Models`) with DeepSeek over an OpenAI-compatible endpoint.
//                    Replaceable: any plugin that provides `durableModels` takes its place and `durable` reactivates on it.
//   @acryldev/durable   requires `durableModels`; provides `durable`; owns one Harness per session id and, when `server` is
//                    configured, the HTTP and SSE listener. Reads the app's `tools` registry if there is one.
//
// Design and rules: docs/plugin-design.md.

import type { Context } from "@deepseek-ai/cordis";
import type { Models } from "../model/models.ts";
import { createModels } from "../model/models.ts";
import { deepseekProvider } from "../model/providers/deepseek.ts";
import { type DurableConfig, type DurableConfigInput, type DurableModelsConfig, durableConfig, durableModelsConfig } from "./config.ts";
import { type Listening, listen, sessionHandler } from "./server.ts";
import { Durable } from "./sessions.ts";
import type { ToolsPort } from "./tools.ts";

export { type DurableConfig, type DurableConfigInput, type DurableModelsConfig, type ServerConfig } from "./config.ts";
export { acquireWriterLock, WriterLocked, type WriterLock } from "./lock.ts";
export { type HandlerOptions, listen, type Listening, sessionHandler } from "./server.ts";
export {
	type Actor,
	Durable,
	type DurableDeps,
	type InboxEntry,
	InvalidSessionId,
	SessionBusy,
	type SessionStatus,
	type SubmitRequest,
	type SubmitResult,
	type Viewer,
	type WatchOptions,
	type WatchSink,
	type WhenBusy,
} from "./sessions.ts";
export { TOOLS_EXTENSION, type ToolsPort, toolsExtension } from "./tools.ts";

/** What `ctx.durable` offers. */
export interface DurableService {
	readonly sessions: Durable;
	/** The session server as a Web handler, for a host that serves it itself (a router mount, a test). */
	fetch(request: Request): Promise<Response>;
	/** Where the server listens; `undefined` when the plugin was configured without `server`. */
	readonly address: { readonly host: string; readonly port: number } | undefined;
}

declare module "@deepseek-ai/cordis" {
	interface Context {
		durable: DurableService;
		durableModels: Models;
	}
}

/** The model layer, DeepSeek by default. The key comes from `apiKey` or `DEEPSEEK_API_KEY` and is read at request time. */
export const durableModels = {
	name: "durable-models",
	Config: durableModelsConfig,
	apply(ctx: Context, config: DurableModelsConfig) {
		const models = createModels();
		models.setProvider(
			deepseekProvider({
				...(config.apiKey === undefined ? {} : { apiKey: config.apiKey }),
				...(config.baseUrl === undefined ? {} : { baseUrl: config.baseUrl }),
			}),
		);
		ctx.provide("durableModels", models);
	},
};

/**
 * Cordis types what `ctx.plugin(durable, config)` accepts from `apply`'s parameter, not from the schema's input type, so the plugin
 * is declared with the input type (defaults not yet applied) and `apply` is written over the validated output.
 */
export interface DurablePlugin {
	readonly name: string;
	readonly inject: readonly string[];
	readonly Config: typeof durableConfig;
	apply(ctx: Context, config: DurableConfigInput): Promise<void>;
}

export const durable: DurablePlugin = {
	name: "durable",
	Config: durableConfig,
	inject: ["durableModels"],
	// Cordis has validated `input` against `Config` (defaults applied) before `apply` runs.
	apply: (ctx, input) => start(ctx, input as DurableConfig),
};

async function start(ctx: Context, config: DurableConfig): Promise<void> {
	const sessions = new Durable({
		dir: config.dir,
		models: () => ctx.durableModels,
		model: config.model,
		replaySafe: config.replaySafe,
		maxRetries: config.maxRetries,
		// Optional on purpose: an app without a tool registry still holds conversations.
		// A service that is not a tool port (DSH's own registry has `schemas()` and `execute()`, not `list()` and `call()`) is refused here, once per
		// submit, with a warning: the conversation still runs, with no tools, instead of failing on the first call to a method that is not there.
		tools: () => {
			const service = ctx.get(config.tools as never) as Partial<ToolsPort> | undefined;
			if (service === undefined) return undefined;
			if (typeof service.list === "function" && typeof service.call === "function") return service as ToolsPort;
			ctx.logger.warn("durable: the service `%s` is not a tool port (it needs list() and call()); no tools are offered", config.tools);
			return undefined;
		},
		report: (error) => ctx.logger.warn("durable: %s", String(error)),
		...(config.instructions === undefined ? {} : { instructions: config.instructions }),
	});
	const handler = sessionHandler(sessions, {
		...(config.server?.token === undefined ? {} : { token: config.server.token }),
		...(config.server === undefined ? {} : { keepAliveMs: config.server.keepAliveMs }),
	});
	let listening: Listening | undefined;
	// One effect owns every resource, so the order is ours: stop listening (ends the streams), then close the Harnesses
	// (they wait out their commits), which releases the writer locks.
	ctx.effect(
		() => async () => {
			await listening?.close();
			await sessions.close();
		},
		"durable: close the server and every session",
	);
	ctx.provide("durable", {
		sessions,
		fetch: handler,
		get address() {
			return listening?.address;
		},
	} satisfies DurableService);
	await sessions.resumeAll();
	if (config.server !== undefined) listening = await listen(handler, config.server);
}
