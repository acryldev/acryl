// Tools from the app's `ctx.tools` registry (the Blends/agent registry: `list()` and `call(name, input, { signal, requestId })`),
// presented to the engine as one extension. A tool the engine runs is committed before it starts; if the process is killed
// mid-call it is NOT run again unless declared replay-safe, and the model is told it was interrupted.

import { defineExtension, defineTool } from "../harness/define.ts";
import type { Extension, ToolRegistration } from "../harness/types.ts";

/** What the bridge needs of the app's tool registry. Structural: no import of the package that provides it. */
export interface ToolsPort {
	list(): ReadonlyArray<{
		readonly name: string;
		readonly description: string;
		readonly parameters?: Readonly<Record<string, unknown>>;
		/** A tool may declare itself repeatable after a kill. */
		readonly replay?: "safe" | "unsafe";
	}>;
	call(
		name: string,
		input: unknown,
		options?: { readonly signal?: AbortSignal; readonly requestId?: string },
	): Promise<unknown>;
}

export const TOOLS_EXTENSION = "app-tools";

const textOf = (result: unknown): string =>
	typeof result === "string" ? result : (JSON.stringify(result) ?? "null");

/** The engine extension for the tools `port` offers now. `replaySafe` names the tools allowed to run again after a kill. */
export function toolsExtension(port: ToolsPort, replaySafe: ReadonlySet<string>): Extension {
	const tools: ToolRegistration[] = port.list().map((entry) =>
		defineTool({
			name: entry.name,
			description: entry.description,
			parameters: entry.parameters ?? { type: "object" },
			...(replaySafe.has(entry.name) || entry.replay === "safe" ? { replay: "safe" as const } : {}),
			async execute(args, api, context) {
				const signal = context.abortSignal;
				const requestId = api.requestId;
				const result = await port.call(entry.name, args, {
					...(signal === undefined ? {} : { signal }),
					...(requestId === undefined ? {} : { requestId }),
				});
				return { output: [{ type: "text", text: textOf(result) }] };
			},
		}),
	);
	return defineExtension({ name: TOOLS_EXTENSION, tools });
}
