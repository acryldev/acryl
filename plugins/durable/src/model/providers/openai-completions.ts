// An OpenAI-compatible chat completions adapter on `fetch` and server-sent events: no vendor SDK. It replaces pi-ai's
// `openai-completions` API (1,687 lines of SDK use, per-host compat tables and prompt-cache tuning) with what an
// OpenAI-compatible endpoint (DeepSeek, OpenAI, vLLM, llama.cpp, OpenRouter) needs for durable's turn loop: messages,
// tools, streamed text, reasoning and tool calls, usage, and cancellation.

import { createProvider, type Provider } from "../models.ts";
import type {
	Api,
	AssistantMessage,
	AssistantMessageEventStream,
	ImageContent,
	JsonObject,
	Message,
	Model,
	ProviderHeaders,
	SimpleStreamOptions,
	StopReason,
	TextContent,
	ThinkingContent,
	Tool,
	ToolCall,
	TranscriptContext,
	Usage,
} from "../types.ts";
import { createAssistantMessageEventStream } from "../utils/event-stream.ts";
import { getIdentityHeaders } from "../utils/identity.ts";
import { parseStreamingJson, parseToolCallArguments } from "../utils/json-parse.ts";
import { getSystemMessageText } from "../utils/text.ts";
import { collapseSystemMessages, getCurrentTools } from "../utils/transcript.ts";
import { transformMessages } from "./transform-messages.ts";

export const OPENAI_COMPLETIONS_API = "openai-completions";

/** What differs between OpenAI-compatible servers, per provider. */
export interface OpenAICompletionsDialect {
	/** Field carrying the output limit. Default `"max_tokens"`; OpenAI's newer models want `"max_completion_tokens"`. */
	readonly maxTokensField?: "max_tokens" | "max_completion_tokens";
	/** Send `reasoning_content` of earlier assistant turns back (DeepSeek requires it with tool calls). */
	readonly replayReasoningContent?: boolean;
	/** `"deepseek"`: `thinking: {type: "enabled" | "disabled"}` from the request's reasoning level. */
	readonly thinkingFormat?: "deepseek";
}

const ZERO_USAGE: Usage = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

type ChatContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
type ChatMessage =
	| { role: "system"; content: string }
	| { role: "user"; content: string | ChatContentPart[] }
	| {
			role: "assistant";
			content: string | null;
			reasoning_content?: string;
			tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
	  }
	| { role: "tool"; tool_call_id: string; content: string };

function textOf(content: readonly (TextContent | ImageContent)[]): string {
	return content.map((block) => (block.type === "text" ? block.text : "(image)")).join("\n");
}

/** The request `messages` of a normalized transcript. Later system messages fold into the leading one. */
export function toChatMessages(
	context: TranscriptContext,
	model: Model<Api>,
	dialect: OpenAICompletionsDialect = {},
): ChatMessage[] {
	const collapsed = collapseSystemMessages(context);
	const head = collapsed.messages[0]?.role === "system" ? collapsed.messages[0] : undefined;
	const rest = head ? collapsed.messages.slice(1) : collapsed.messages;
	const result: ChatMessage[] = [];
	const systemText = head ? getSystemMessageText(head) : "";
	if (systemText.length > 0) result.push({ role: "system", content: systemText });

	for (const message of transformMessages(rest as Message[], model)) {
		if (message.role === "user") {
			if (typeof message.content === "string") {
				result.push({ role: "user", content: message.content });
			} else {
				result.push({
					role: "user",
					content: message.content.map(
						(part): ChatContentPart =>
							part.type === "text"
								? { type: "text", text: part.text }
								: { type: "image_url", image_url: { url: `data:${part.mimeType};base64,${part.data}` } },
					),
				});
			}
		} else if (message.role === "assistant") {
			const text = message.content
				.filter((block): block is TextContent => block.type === "text")
				.map((block) => block.text)
				.join("");
			const reasoning = message.content
				.filter((block): block is ThinkingContent => block.type === "thinking")
				.map((block) => block.thinking)
				.join("");
			const calls = message.content.filter((block): block is ToolCall => block.type === "toolCall");
			result.push({
				role: "assistant",
				content: text.length > 0 ? text : null,
				...(dialect.replayReasoningContent && reasoning.length > 0 ? { reasoning_content: reasoning } : {}),
				...(calls.length > 0
					? {
							tool_calls: calls.map((call) => ({
								id: call.id,
								type: "function" as const,
								function: { name: call.name, arguments: JSON.stringify(call.arguments) },
							})),
						}
					: {}),
			});
		} else if (message.role === "toolResult") {
			result.push({ role: "tool", tool_call_id: message.toolCallId, content: textOf(message.content) });
		}
		// Transcript system messages were folded into the leading one above.
	}
	return result;
}

function toChatTools(tools: readonly Tool[]) {
	return tools.map((tool) => ({
		type: "function" as const,
		function: { name: tool.name, description: tool.description, parameters: tool.parameters },
	}));
}

function mapStopReason(reason: string | null | undefined): StopReason {
	switch (reason) {
		case "length":
			return "length";
		case "tool_calls":
		case "function_call":
			return "toolUse";
		case "content_filter":
			return "error";
		default:
			return "stop";
	}
}

interface ChatUsage {
	prompt_tokens?: number;
	completion_tokens?: number;
	total_tokens?: number;
	// DeepSeek reports the cached share of the prompt here, OpenAI under prompt_tokens_details.
	prompt_cache_hit_tokens?: number;
	prompt_tokens_details?: { cached_tokens?: number };
	completion_tokens_details?: { reasoning_tokens?: number };
}

function usageOf(model: Model<Api>, raw: ChatUsage | undefined): Usage {
	if (!raw) return structuredClone(ZERO_USAGE);
	const cacheRead = raw.prompt_cache_hit_tokens ?? raw.prompt_tokens_details?.cached_tokens ?? 0;
	const promptTokens = raw.prompt_tokens ?? 0;
	const input = Math.max(0, promptTokens - cacheRead);
	const output = raw.completion_tokens ?? 0;
	const perMillion = (tokens: number, rate: number) => (tokens * rate) / 1_000_000;
	const cost = {
		input: perMillion(input, model.cost.input),
		output: perMillion(output, model.cost.output),
		cacheRead: perMillion(cacheRead, model.cost.cacheRead),
		cacheWrite: 0,
		total: 0,
	};
	cost.total = cost.input + cost.output + cost.cacheRead;
	const reasoning = raw.completion_tokens_details?.reasoning_tokens;
	return {
		input,
		output,
		cacheRead,
		cacheWrite: 0,
		...(reasoning === undefined ? {} : { reasoning }),
		totalTokens: raw.total_tokens ?? promptTokens + output,
		cost,
	};
}

/** The request headers: identity defaults below model, provider and request headers; `null` removes a header. */
function requestHeaders(
	model: Model<Api>,
	providerHeaders: ProviderHeaders | undefined,
	options: SimpleStreamOptions | undefined,
): Record<string, string> {
	const merged: Record<string, string | null> = {
		"Content-Type": "application/json",
		Accept: "text/event-stream",
		...getIdentityHeaders(model, options?.identity),
	};
	for (const source of [providerHeaders, model.headers, options?.headers]) {
		for (const [name, value] of Object.entries(source ?? {})) {
			for (const existing of Object.keys(merged)) if (existing.toLowerCase() === name.toLowerCase()) delete merged[existing];
			merged[name] = value;
		}
	}
	if (options?.apiKey !== undefined) merged.Authorization = `Bearer ${options.apiKey}`;
	return Object.fromEntries(Object.entries(merged).filter((entry): entry is [string, string] => entry[1] !== null));
}

/** Server-sent events of a response body, as their `data:` payloads. */
async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
	const decoder = new TextDecoder();
	let buffer = "";
	const reader = body.getReader();
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			for (;;) {
				const end = buffer.search(/\r?\n\r?\n/);
				if (end < 0) break;
				const event = buffer.slice(0, end);
				buffer = buffer.slice(end).replace(/^\r?\n\r?\n/, "");
				const data = event
					.split(/\r?\n/)
					.filter((line) => line.startsWith("data:"))
					.map((line) => line.slice(5).replace(/^ /, ""))
					.join("\n");
				if (data.length > 0) yield data;
			}
		}
		const last = buffer
			.split(/\r?\n/)
			.filter((line) => line.startsWith("data:"))
			.map((line) => line.slice(5).replace(/^ /, ""))
			.join("\n");
		if (last.length > 0) yield last;
	} finally {
		reader.releaseLock();
	}
}

interface ChatChunk {
	id?: string;
	model?: string;
	usage?: ChatUsage | null;
	choices?: {
		finish_reason?: string | null;
		delta?: {
			content?: string | null;
			reasoning_content?: string | null;
			tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
		};
	}[];
}

function errorMessage(model: Model<Api>, error: unknown, signal: AbortSignal | undefined): AssistantMessage {
	return {
		role: "assistant",
		content: [],
		api: model.api,
		provider: model.provider,
		model: model.id,
		usage: structuredClone(ZERO_USAGE),
		stopReason: signal?.aborted ? "aborted" : "error",
		errorMessage: error instanceof Error ? error.message : String(error),
		timestamp: Date.now(),
	};
}

/** Streams one chat completion. Request, protocol and transport failures end the stream with an `error` event. */
export function streamOpenAICompletions(
	model: Model<Api>,
	context: TranscriptContext,
	options: SimpleStreamOptions | undefined,
	providerHeaders: ProviderHeaders | undefined,
	dialect: OpenAICompletionsDialect = {},
): AssistantMessageEventStream {
	const stream = createAssistantMessageEventStream();
	const output: AssistantMessage = {
		role: "assistant",
		content: [],
		api: model.api,
		provider: model.provider,
		model: model.id,
		usage: structuredClone(ZERO_USAGE),
		stopReason: "stop",
		timestamp: Date.now(),
	};

	void (async () => {
		try {
			const fetchImpl = options?.fetch ?? globalThis.fetch;
			const tools = getCurrentTools(context.messages);
			const body: Record<string, unknown> = {
				model: model.id,
				messages: toChatMessages(context, model, dialect),
				stream: true,
				stream_options: { include_usage: true },
				...(tools.length > 0 ? { tools: toChatTools(tools) } : {}),
				...(tools.length > 0 && options?.toolChoice !== undefined ? { tool_choice: options.toolChoice } : {}),
				...(options?.temperature === undefined ? {} : { temperature: options.temperature }),
				...((options?.maxTokens ?? model.maxTokens) === undefined
					? {}
					: { [dialect.maxTokensField ?? "max_tokens"]: options?.maxTokens ?? model.maxTokens }),
				...model.samplingParams,
				...options?.samplingParams,
			};
			if (dialect.thinkingFormat === "deepseek" && model.reasoning) {
				body.thinking = { type: options?.reasoning ? "enabled" : "disabled" };
				if (options?.reasoning) body.reasoning_effort = model.thinkingLevelMap?.[options.reasoning] ?? options.reasoning;
			}
			const payload = (await options?.onPayload?.(body, model)) ?? body;

			const response = await fetchImpl(`${model.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
				method: "POST",
				headers: requestHeaders(model, providerHeaders, options),
				body: JSON.stringify(payload),
				...(options?.signal === undefined ? {} : { signal: options.signal }),
			});
			await options?.onResponse?.({ status: response.status, headers: Object.fromEntries(response.headers) }, model);
			if (!response.ok || !response.body) {
				const text = await response.text().catch(() => "");
				throw new Error(`${response.status} ${response.statusText}${text ? `: ${text.slice(0, 2000)}` : ""}`.trim());
			}

			stream.push({ type: "start", partial: output });
			let current: { kind: "text" | "thinking" } | { kind: "tool"; index: number; json: string } | undefined;
			const toolBlocks = new Map<number, { block: ToolCall; json: string; contentIndex: number }>();
			const close = () => {
				if (!current) return;
				const contentIndex = output.content.length - 1;
				const block = output.content[contentIndex];
				if (current.kind === "text" && block?.type === "text")
					stream.push({ type: "text_end", contentIndex, content: block.text, partial: output });
				else if (current.kind === "thinking" && block?.type === "thinking")
					stream.push({ type: "thinking_end", contentIndex, content: block.thinking, partial: output });
				else if (current.kind === "tool" && block?.type === "toolCall") {
					const entry = toolBlocks.get(current.index);
					if (entry) Object.assign(entry.block, parseToolCallArguments(entry.json));
					stream.push({ type: "toolcall_end", contentIndex, toolCall: block, partial: output });
				}
				current = undefined;
			};

			let finish: string | null | undefined;
			for await (const data of sseData(response.body)) {
				if (data === "[DONE]") break;
				const chunk = JSON.parse(data) as ChatChunk;
				if (chunk.id && output.responseId === undefined) output.responseId = chunk.id;
				if (chunk.model && chunk.model !== model.id) output.responseModel = chunk.model;
				if (chunk.usage) output.usage = usageOf(model, chunk.usage);
				const choice = chunk.choices?.[0];
				if (!choice) continue;
				if (choice.finish_reason) finish = choice.finish_reason;
				const delta = choice.delta;
				if (!delta) continue;

				if (delta.reasoning_content) {
					if (current?.kind !== "thinking") {
						close();
						output.content.push({ type: "thinking", thinking: "" });
						current = { kind: "thinking" };
						stream.push({ type: "thinking_start", contentIndex: output.content.length - 1, partial: output });
					}
					const block = output.content[output.content.length - 1] as ThinkingContent;
					block.thinking += delta.reasoning_content;
					stream.push({
						type: "thinking_delta",
						contentIndex: output.content.length - 1,
						delta: delta.reasoning_content,
						partial: output,
					});
				}
				if (delta.content) {
					if (current?.kind !== "text") {
						close();
						output.content.push({ type: "text", text: "" });
						current = { kind: "text" };
						stream.push({ type: "text_start", contentIndex: output.content.length - 1, partial: output });
					}
					const block = output.content[output.content.length - 1] as TextContent;
					block.text += delta.content;
					stream.push({
						type: "text_delta",
						contentIndex: output.content.length - 1,
						delta: delta.content,
						partial: output,
					});
				}
				for (const call of delta.tool_calls ?? []) {
					let entry = toolBlocks.get(call.index);
					if (!entry || (call.id && entry.block.id !== call.id)) {
						close();
						const block: ToolCall = { type: "toolCall", id: call.id ?? `call_${call.index}`, name: call.function?.name ?? "", arguments: {} };
						output.content.push(block);
						entry = { block, json: "", contentIndex: output.content.length - 1 };
						toolBlocks.set(call.index, entry);
						current = { kind: "tool", index: call.index, json: "" };
						stream.push({ type: "toolcall_start", contentIndex: entry.contentIndex, partial: output });
					}
					if (call.function?.name && entry.block.name === "") entry.block.name = call.function.name;
					const piece = call.function?.arguments ?? "";
					entry.json += piece;
					entry.block.arguments = parseStreamingJson<JsonObject>(entry.json);
					stream.push({ type: "toolcall_delta", contentIndex: entry.contentIndex, delta: piece, partial: output });
				}
			}
			close();
			if (options?.signal?.aborted) throw new Error("Request was aborted");
			if (finish === undefined && output.content.length === 0) throw new Error("The response ended with no content");
			output.stopReason =
				output.content.some((block) => block.type === "toolCall") && mapStopReason(finish) === "stop"
					? "toolUse"
					: mapStopReason(finish);
			if (finish) output.rawStopReason = finish;
			if (output.stopReason === "error") output.errorMessage = `The provider stopped the response (${finish})`;
			if (output.stopReason === "error") {
				stream.push({ type: "error", reason: "error", error: output });
				stream.end(output);
			} else {
				stream.push({
					type: "done",
					reason: output.stopReason as "stop" | "length" | "toolUse",
					message: output,
				});
				stream.end(output);
			}
		} catch (error) {
			const failed = errorMessage(model, error, options?.signal);
			failed.content = output.content;
			failed.usage = output.usage;
			stream.push({ type: "error", reason: failed.stopReason as "aborted" | "error", error: failed });
			stream.end(failed);
		}
	})();

	return stream;
}

export interface OpenAICompatibleProviderOptions {
	id: string;
	name?: string;
	/** Base URL up to the version segment, e.g. `https://api.deepseek.com/v1`; `/chat/completions` is appended. */
	baseUrl: string;
	/** Models served at `baseUrl`; their `baseUrl`, `provider` and `api` are filled in. */
	models: readonly OpenAICompatibleModelDefinition[];
	/** The API key, or where to read it at request time. Omit for a server without one. */
	apiKey?: string | (() => string | undefined | Promise<string | undefined>);
	headers?: ProviderHeaders;
	dialect?: OpenAICompletionsDialect;
}

export interface OpenAICompatibleModelDefinition {
	id: string;
	name?: string;
	reasoning?: boolean;
	input?: ("text" | "image")[];
	contextWindow: number;
	maxTokens: number;
	/** USD per million tokens. Default: free. */
	cost?: Model<Api>["cost"];
	thinkingLevelMap?: Model<Api>["thinkingLevelMap"];
}

/** A provider for any OpenAI-compatible chat completions endpoint. */
export function openaiCompatibleProvider(options: OpenAICompatibleProviderOptions): Provider {
	const models: Model<Api>[] = options.models.map((definition) => ({
		id: definition.id,
		name: definition.name ?? definition.id,
		api: OPENAI_COMPLETIONS_API,
		provider: options.id,
		baseUrl: options.baseUrl,
		reasoning: definition.reasoning ?? false,
		input: definition.input ?? ["text"],
		cost: definition.cost ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		contextWindow: definition.contextWindow,
		maxTokens: definition.maxTokens,
		...(definition.thinkingLevelMap === undefined ? {} : { thinkingLevelMap: definition.thinkingLevelMap }),
	}));
	const apiKey = options.apiKey;
	return createProvider({
		id: options.id,
		...(options.name === undefined ? {} : { name: options.name }),
		baseUrl: options.baseUrl,
		...(options.headers === undefined ? {} : { headers: options.headers }),
		...(apiKey === undefined ? {} : { apiKey: typeof apiKey === "string" ? () => apiKey : apiKey }),
		models,
		api: {
			streamSimple: (model, context, streamOptions) =>
				streamOpenAICompletions(model, context, streamOptions, options.headers, options.dialect),
		},
	});
}
