// The model layer of @acryldev/durable: the part of pi-ai that durable uses, behind the `Models` interface.

export type * from "./types.ts";
export { type CreateModelsOptions, type CreateProviderOptions, createModels, createProvider, ModelsError, type ModelsErrorCode, type Models, type MutableModels, type Provider, type ApiKeySource } from "./models.ts";
export { fauxAssistantMessage, fauxProvider, fauxText, fauxThinking, fauxToolCall } from "./providers/faux.ts";
export type { FauxProviderHandle, FauxResponseFactory, FauxResponseStep, RegisterFauxProviderOptions } from "./providers/faux.ts";
export { registerSessionResourceCleanup } from "./session-resources.ts";
export { type ClientAttribution, type ClientIdentity, mergeClientIdentity, withClientIdentity } from "./utils/identity.ts";
export { normalizeContext } from "./utils/transcript.ts";
export { ToolCallArgumentsStream } from "./utils/streaming-json.ts";
export { uuidv7 } from "./utils/uuid.ts";
export { deepseekProvider, type DeepSeekProviderOptions } from "./providers/deepseek.ts";
export {
	type OpenAICompatibleModelDefinition,
	type OpenAICompatibleProviderOptions,
	openaiCompatibleProvider,
} from "./providers/openai-completions.ts";
