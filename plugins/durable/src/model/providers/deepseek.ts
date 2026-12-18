import type { Provider } from "../models.ts";
import type { ProviderHeaders } from "../types.ts";
import { openaiCompatibleProvider } from "./openai-completions.ts";

export const DEEPSEEK_BASE_URL = "https://api.deepseek.com/v1";

export interface DeepSeekProviderOptions {
	/** The API key, or where to read it at request time. Default: the `DEEPSEEK_API_KEY` environment variable. */
	apiKey?: string | (() => string | undefined | Promise<string | undefined>);
	baseUrl?: string;
	headers?: ProviderHeaders;
}

// Prices are USD per million tokens (api-docs.deepseek.com/quick_start/pricing, as pi's catalog had them at 203feef).
const FLASH_THINKING = { minimal: null, low: "low", medium: null, high: "high", max: "max" } as const;
const PRO_THINKING = { minimal: null, low: null, medium: null, high: "high", max: "max" } as const;

/** DeepSeek through its OpenAI-compatible endpoint. */
export function deepseekProvider(options: DeepSeekProviderOptions = {}): Provider {
	return openaiCompatibleProvider({
		id: "deepseek",
		name: "DeepSeek",
		baseUrl: options.baseUrl ?? DEEPSEEK_BASE_URL,
		apiKey: options.apiKey ?? (() => process.env.DEEPSEEK_API_KEY),
		...(options.headers === undefined ? {} : { headers: options.headers }),
		dialect: { replayReasoningContent: true, thinkingFormat: "deepseek" },
		models: [
			{
				// DeepSeek's current Flash id (its pricing page, 2026-12-10); "deepseek-v4-flash" below is a retired alias it still serves.
				id: "deepseek-flash",
				name: "DeepSeek Flash",
				reasoning: true,
				thinkingLevelMap: FLASH_THINKING,
				input: ["text"],
				cost: { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 },
				contextWindow: 1_000_000,
				maxTokens: 384_000,
			},
			{
				id: "deepseek-v4-flash",
				name: "DeepSeek V4 Flash (retired alias)",
				reasoning: true,
				thinkingLevelMap: FLASH_THINKING,
				input: ["text"],
				cost: { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 },
				contextWindow: 1_000_000,
				maxTokens: 384_000,
			},
			{
				id: "deepseek-v4-pro",
				name: "DeepSeek V4 Pro",
				reasoning: true,
				thinkingLevelMap: PRO_THINKING,
				input: ["text"],
				cost: { input: 1.32, output: 3.96, cacheRead: 0.044, cacheWrite: 0 },
				contextWindow: 1_000_000,
				maxTokens: 384_000,
			},
		],
	});
}
