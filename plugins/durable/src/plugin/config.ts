// Validated configuration of the `durable` plugin and of the `durable-models` plugin. Cordis validates a plugin's config
// through a Standard Schema (`Config`); these are written by hand over plain types so the package needs no schema library
// beyond what the engine already carries.

import type { ModelRef } from "../harness/types.ts";

export interface ServerConfig {
	/** Interface to listen on. Default loopback: the box's gateway authenticates and forwards; nothing here is public. */
	host: string;
	/** 0 picks a free port (`Durable.address` says which). */
	port: number;
	/** When set, every request needs `Authorization: Bearer <token>`. */
	token?: string;
	/** Comment line sent on an idle event stream so proxies keep it open. */
	keepAliveMs: number;
}

export interface DurableConfig {
	/** Folder of the session files: one SQLite file per session id (`<dir>/<id>.sqlite`). */
	dir: string;
	/** The model a new session starts with; the provider is whatever `durableModels` offers under that id. */
	model: ModelRef;
	/** The agent's standing instructions for a new session. */
	instructions?: string;
	/** Tools (by name) that may run again after a kill. Every other tool is not run again: the model is told it was interrupted. */
	replaySafe: string[];
	/** Model request retries per run before it ends `unanswered` (spec 030 FR-002: 3). */
	maxRetries: number;
	/** The Cordis service that offers the tools (a `ToolsPort`: `list()` and `call()`). Default `tools`; a host whose own `tools` is another shape names a bridge service. */
	tools: string;
	/** Listen for the session server. Absent: no socket is opened; `ctx.durable.fetch` still serves requests in process. */
	server?: ServerConfig;
}

export interface DurableModelsConfig {
	/** Falls back to the `DEEPSEEK_API_KEY` environment variable, read at request time. Never written to a session file. */
	apiKey?: string;
	baseUrl?: string;
}

type Issue = { readonly message: string; readonly path?: readonly string[] };
type Result<T> = { readonly value: T } | { readonly issues: readonly Issue[] };

/** A Standard Schema (https://standardschema.dev) over a validator function: what Cordis reads as a plugin's `Config`. */
function schema<I, O>(vendor: string, validate: (input: unknown) => Result<O>) {
	return {
		"~standard": { version: 1 as const, vendor, validate, types: undefined as unknown as { input: I; output: O } },
	};
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const DEFAULT_MODEL: ModelRef = { provider: "deepseek", modelId: "deepseek-flash" };

function nonEmptyString(value: unknown, path: string, issues: Issue[]): string | undefined {
	if (typeof value === "string" && value.trim() !== "") return value;
	issues.push({ message: "must be a non-empty string", path: [path] });
	return undefined;
}

function validateServer(raw: unknown, issues: Issue[]): ServerConfig | undefined {
	if (!isObject(raw)) {
		issues.push({ message: "must be an object", path: ["server"] });
		return undefined;
	}
	const { host = "127.0.0.1", port = 0, token, keepAliveMs = 15_000 } = raw;
	if (typeof host !== "string" || host === "") issues.push({ message: "must be a host name", path: ["server", "host"] });
	if (!Number.isInteger(port) || (port as number) < 0 || (port as number) > 65_535)
		issues.push({ message: "must be an integer from 0 to 65535", path: ["server", "port"] });
	if (token !== undefined && (typeof token !== "string" || token === ""))
		issues.push({ message: "must be a non-empty string", path: ["server", "token"] });
	if (!Number.isInteger(keepAliveMs) || (keepAliveMs as number) < 100)
		issues.push({ message: "must be an integer of 100 or more", path: ["server", "keepAliveMs"] });
	return {
		host: host as string,
		port: port as number,
		keepAliveMs: keepAliveMs as number,
		...(token === undefined ? {} : { token: token as string }),
	};
}

export type DurableConfigInput = Partial<Omit<DurableConfig, "dir" | "server" | "model">> & {
	dir: string;
	model?: Partial<ModelRef>;
	server?: Partial<ServerConfig> | true;
};

export const durableConfig = schema<DurableConfigInput, DurableConfig>("acryldev-durable", (input) => {
	if (!isObject(input)) return { issues: [{ message: "the durable plugin needs a config: { dir }" }] };
	const issues: Issue[] = [];
	const dir = nonEmptyString(input.dir, "dir", issues);
	const model = input.model ?? {};
	if (!isObject(model)) issues.push({ message: "must be an object", path: ["model"] });
	const provider = isObject(model) ? (model.provider ?? DEFAULT_MODEL.provider) : DEFAULT_MODEL.provider;
	const modelId = isObject(model) ? (model.modelId ?? DEFAULT_MODEL.modelId) : DEFAULT_MODEL.modelId;
	if (typeof provider !== "string" || typeof modelId !== "string")
		issues.push({ message: "provider and modelId must be strings", path: ["model"] });
	const replaySafe = input.replaySafe ?? [];
	if (!Array.isArray(replaySafe) || replaySafe.some((name) => typeof name !== "string"))
		issues.push({ message: "must be a list of tool names", path: ["replaySafe"] });
	const maxRetries = input.maxRetries ?? 3;
	if (!Number.isInteger(maxRetries) || (maxRetries as number) < 0)
		issues.push({ message: "must be an integer of 0 or more", path: ["maxRetries"] });
	const tools = input.tools ?? "tools";
	if (typeof tools !== "string" || tools.trim() === "") issues.push({ message: "must be the name of a service", path: ["tools"] });
	if (input.instructions !== undefined && typeof input.instructions !== "string")
		issues.push({ message: "must be a string", path: ["instructions"] });
	const server = input.server === undefined ? undefined : validateServer(input.server === true ? {} : input.server, issues);
	if (issues.length > 0) return { issues };
	return {
		value: {
			dir: dir as string,
			model: { provider: provider as string, modelId: modelId as string },
			replaySafe: replaySafe as string[],
			maxRetries: maxRetries as number,
			tools: tools as string,
			...(input.instructions === undefined ? {} : { instructions: input.instructions as string }),
			...(server === undefined ? {} : { server }),
		},
	};
});

export const durableModelsConfig = schema<DurableModelsConfig | undefined, DurableModelsConfig>(
	"acryldev-durable",
	(input) => {
		if (input === undefined) return { value: {} };
		if (!isObject(input)) return { issues: [{ message: "must be an object" }] };
		const issues: Issue[] = [];
		for (const key of ["apiKey", "baseUrl"] as const)
			if (input[key] !== undefined && (typeof input[key] !== "string" || input[key] === ""))
				issues.push({ message: "must be a non-empty string", path: [key] });
		if (issues.length > 0) return { issues };
		return { value: { ...input } as DurableModelsConfig };
	},
);
