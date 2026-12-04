// The model layer durable runs on. pi-ai's `Models` is a catalog with auth stores, OAuth and image and classifier
// operations; durable calls five methods of it (getModel, streamSimple, completeSimple, fetchDeferred, cancelDeferred),
// so this is the part of it that those five need: providers by id, an API key per provider or per request, and the
// same stream contract (setup failures end the stream with an error event, never a throw).

import { lazyStream } from "./lazy.ts";
import type {
	Api,
	AssistantMessage,
	AssistantMessageEventStream,
	Context,
	DeferredCancelOptions,
	DeferredFetchOptions,
	DeferredHandle,
	Model,
	ProviderHeaders,
	ProviderStreams,
	SimpleStreamOptions,
	TranscriptContext,
} from "./types.ts";
import { type ClientIdentity, mergeClientIdentity } from "./utils/identity.ts";
import { normalizeContext } from "./utils/transcript.ts";

export type ModelsErrorCode = "provider" | "stream";

/** A request that cannot be dispatched: no such provider, or a provider without the operation. */
export class ModelsError extends Error {
	readonly code: ModelsErrorCode;

	constructor(code: ModelsErrorCode, message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "ModelsError";
		this.code = code;
	}
}

/** Resolves a provider's API key at request time (an environment variable, a vault). `undefined`: no key configured. */
export type ApiKeySource = () => string | undefined | Promise<string | undefined>;

/**
 * One provider: its chat models and how to stream them. Providers own request behavior; `Models` picks the provider
 * that owns the model and resolves its key.
 */
export interface Provider {
	readonly id: string;
	readonly name: string;
	readonly baseUrl?: string;
	readonly headers?: ProviderHeaders;
	/** The provider's API key; a request's own `apiKey` wins. Absent for providers without a key. */
	readonly apiKey?: ApiKeySource;
	/** Current known chat models, sync. Must not throw; `Models` treats a throwing implementation as having none. */
	getModels(): readonly Model<Api>[];
	/** Stream a normalized transcript. `Models` normalizes the caller's `Context` before dispatching here. */
	streamSimple(
		model: Model<Api>,
		context: TranscriptContext,
		options?: SimpleStreamOptions,
	): AssistantMessageEventStream;
	fetchDeferred?(
		model: Model<Api>,
		handle: DeferredHandle,
		options?: DeferredFetchOptions,
	): AssistantMessageEventStream;
	cancelDeferred?(model: Model<Api>, handle: DeferredHandle, options?: DeferredCancelOptions): Promise<void>;
}

/**
 * What the Harness needs of a model layer. A request that fails (unknown provider, a failed request) ends its stream
 * with an error `AssistantMessage`, which `completeSimple` and `fetchDeferred` resolve to; only `cancelDeferred`
 * rejects.
 */
export interface Models {
	getProviders(): readonly Provider[];
	getProvider(id: string): Provider | undefined;
	/** Sync read of last-known chat models from one provider or all providers. */
	getModels(provider?: string): readonly Model<Api>[];
	/** Sync lookup against last-known lists. */
	getModel(provider: string, id: string): Model<Api> | undefined;
	streamSimple(model: Model<Api>, context: Context, options?: SimpleStreamOptions): AssistantMessageEventStream;
	completeSimple(model: Model<Api>, context: Context, options?: SimpleStreamOptions): Promise<AssistantMessage>;
	fetchDeferred(model: Model<Api>, handle: DeferredHandle, options?: DeferredFetchOptions): Promise<AssistantMessage>;
	cancelDeferred(model: Model<Api>, handle: DeferredHandle, options?: DeferredCancelOptions): Promise<void>;
}

export interface MutableModels extends Models {
	/** Upsert/replace by provider.id. Provider ids are unique. */
	setProvider(provider: Provider): void;
	deleteProvider(id: string): void;
	clearProviders(): void;
}

export interface CreateModelsOptions {
	/** Default identity of every request; a request's `identity` overrides it field by field. */
	identity?: ClientIdentity;
}

class ModelsImpl implements MutableModels {
	private readonly providers = new Map<string, Provider>();
	private readonly identity: ClientIdentity | undefined;

	constructor(options?: CreateModelsOptions) {
		this.identity = options?.identity;
	}

	setProvider(provider: Provider): void {
		this.providers.set(provider.id, provider);
	}

	deleteProvider(id: string): void {
		this.providers.delete(id);
	}

	clearProviders(): void {
		this.providers.clear();
	}

	getProviders(): readonly Provider[] {
		return Array.from(this.providers.values());
	}

	getProvider(id: string): Provider | undefined {
		return this.providers.get(id);
	}

	getModels(provider?: string): readonly Model<Api>[] {
		const entries = provider === undefined ? [...this.providers.values()] : [this.providers.get(provider)];
		const models: Model<Api>[] = [];
		for (const entry of entries) {
			if (entry === undefined) continue;
			try {
				models.push(...entry.getModels());
			} catch {
				// Best-effort: an ill-behaved provider yields no models.
			}
		}
		return models;
	}

	getModel(provider: string, id: string): Model<Api> | undefined {
		return this.getModels(provider).find((model) => model.id === id);
	}

	private requireProvider(model: Model<Api>): Provider {
		const provider = this.providers.get(model.provider);
		if (!provider) throw new ModelsError("provider", `Unknown provider: ${model.provider}`);
		return provider;
	}

	/** The provider's key and the merged headers and identity of one request. */
	private async applyRequest<T extends SimpleStreamOptions | DeferredFetchOptions | DeferredCancelOptions>(
		provider: Provider,
		options: T | undefined,
	): Promise<T> {
		const apiKey = options?.apiKey ?? (await provider.apiKey?.());
		const identity = mergeClientIdentity(this.identity, options?.identity);
		return {
			...options,
			...(apiKey === undefined ? {} : { apiKey }),
			...(identity === undefined ? {} : { identity }),
		} as T;
	}

	streamSimple(model: Model<Api>, context: Context, options?: SimpleStreamOptions): AssistantMessageEventStream {
		const transcript = normalizeContext(context);
		return lazyStream(
			model,
			async () => {
				const provider = this.requireProvider(model);
				return provider.streamSimple(model, transcript, await this.applyRequest(provider, options));
			},
			options?.signal,
		);
	}

	completeSimple(model: Model<Api>, context: Context, options?: SimpleStreamOptions): Promise<AssistantMessage> {
		return this.streamSimple(model, context, options).result();
	}

	fetchDeferred(model: Model<Api>, handle: DeferredHandle, options?: DeferredFetchOptions): Promise<AssistantMessage> {
		return lazyStream(
			model,
			async () => {
				const provider = this.requireProvider(model);
				if (!provider.fetchDeferred) {
					throw new ModelsError("provider", `Provider ${model.provider} does not support deferred responses`);
				}
				return provider.fetchDeferred(model, handle, await this.applyRequest(provider, options));
			},
			options?.signal,
		).result();
	}

	async cancelDeferred(model: Model<Api>, handle: DeferredHandle, options?: DeferredCancelOptions): Promise<void> {
		const provider = this.requireProvider(model);
		if (!provider.cancelDeferred) {
			throw new ModelsError("provider", `Provider ${model.provider} does not support deferred responses`);
		}
		await provider.cancelDeferred(model, handle, await this.applyRequest(provider, options));
	}
}

export function createModels(options?: CreateModelsOptions): MutableModels {
	return new ModelsImpl(options);
}

export interface CreateProviderOptions {
	id: string;
	/** Display name. Default: `id`. */
	name?: string;
	baseUrl?: string;
	headers?: ProviderHeaders;
	apiKey?: ApiKeySource;
	models: readonly Model<Api>[];
	/** One implementation for all models, or a map keyed by `model.api` for mixed-API providers. */
	api: ProviderStreams | Partial<Record<string, ProviderStreams>>;
}

/**
 * Builds a provider from parts. A single `api` streams all models; an `api` map dispatches on `model.api`, and a model
 * whose api has no entry produces a stream error.
 */
export function createProvider(input: CreateProviderOptions): Provider {
	const single = typeof (input.api as ProviderStreams).streamSimple === "function" ? (input.api as ProviderStreams) : undefined;
	const byApi = single ? undefined : (input.api as Partial<Record<string, ProviderStreams>>);
	const streams = single ? [single] : Object.values(byApi ?? {}).filter((entry) => entry !== undefined);
	if (streams.length === 0) throw new Error(`Provider ${input.id}: "api" needs at least one implementation.`);
	const apiFor = (model: Model<Api>): ProviderStreams | undefined => single ?? byApi?.[model.api];
	const missing = (model: Model<Api>, why: string, signal?: AbortSignal): AssistantMessageEventStream =>
		lazyStream(
			model,
			async () => {
				throw new ModelsError("stream", `Provider ${input.id} ${why} "${model.api}"`);
			},
			signal,
		);

	const provider: Provider = {
		id: input.id,
		name: input.name ?? input.id,
		baseUrl: input.baseUrl,
		headers: input.headers,
		apiKey: input.apiKey,
		getModels: () => input.models,
		streamSimple: (model, context, options) =>
			apiFor(model)?.streamSimple(model, context, options) ??
			missing(model, "has no API implementation for", options?.signal),
	};
	if (streams.some((entry) => entry.fetchDeferred !== undefined)) {
		provider.fetchDeferred = (model, handle, options) =>
			apiFor(model)?.fetchDeferred?.(model, handle, options) ??
			missing(model, "does not support deferred responses for", options?.signal);
	}
	if (streams.some((entry) => entry.cancelDeferred !== undefined)) {
		provider.cancelDeferred = async (model, handle, options) => {
			const implementation = apiFor(model);
			if (!implementation?.cancelDeferred) {
				throw new ModelsError("provider", `Provider ${input.id} cannot cancel deferred responses for "${model.api}"`);
			}
			await implementation.cancelDeferred(model, handle, options);
		};
	}
	return provider;
}
