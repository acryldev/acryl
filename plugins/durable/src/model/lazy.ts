// From pi-ai api/lazy.ts (`lazyStream` only; `lazyApi` loads provider modules lazily and is not needed here).

import type { Api, AssistantMessage, AssistantMessageEvent, Model } from "./types.ts";
import { AssistantMessageEventStream } from "./utils/event-stream.ts";

function createSetupErrorMessage(
	model: Model<Api>,
	error: unknown,
	timestamp: number,
	stopReason: "error" | "aborted",
): AssistantMessage {
	return {
		role: "assistant",
		content: [],
		api: model.api,
		provider: model.provider,
		model: model.id,
		usage: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		stopReason,
		errorMessage: error instanceof Error ? error.message : String(error),
		timestamp,
	};
}

function hasResult(
	source: AsyncIterable<AssistantMessageEvent>,
): source is AsyncIterable<AssistantMessageEvent> & { result(): Promise<AssistantMessage> } {
	return typeof (source as { result?: unknown }).result === "function";
}

async function forwardStream(
	target: AssistantMessageEventStream,
	source: AsyncIterable<AssistantMessageEvent>,
): Promise<void> {
	let result: AssistantMessage | undefined;
	for await (const event of source) {
		target.push(event);
		if (event.type === "done") result = event.message;
		else if (event.type === "error") result = event.error;
	}
	if (hasResult(source)) result = await source.result();
	target.end(result);
}

/**
 * Returns a stream synchronously while running async setup (auth resolution) behind it. Setup failures terminate the
 * stream with an error event.
 */
export function lazyStream(
	model: Model<Api>,
	setup: () => Promise<AsyncIterable<AssistantMessageEvent>>,
	signal?: AbortSignal,
): AssistantMessageEventStream {
	const startedAt = Date.now();
	const outer = new AssistantMessageEventStream();
	setup()
		.then((inner) => forwardStream(outer, inner))
		.catch((error) => {
			const reason = signal?.aborted ? "aborted" : "error";
			const message = createSetupErrorMessage(model, error, startedAt, reason);
			outer.push({ type: "error", reason, error: message });
			outer.end(message);
		});
	return outer;
}
