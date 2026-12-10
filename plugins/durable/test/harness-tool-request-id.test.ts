// T103 (WebBoxes 030 FR-004): an app tool reached through toolsExtension sees the requestId of the submission whose run
// called it, also after the host is killed and the run resumes. The tool is replay-safe, so the resumed run calls it again.

import { fauxAssistantMessage, fauxText, fauxToolCall } from "../src/model/index.ts";
import type { Harness } from "../src/index.ts";
import { type ToolsPort, toolsExtension } from "../src/plugin/tools.ts";
import type { SessionImpl } from "../src/session/session.ts";
import { describe, expect, it } from "vitest";
import { allEntries, type ChatSetup, chatSetup, openChat, textOf } from "./chat-support.ts";
import { ControlledStorage, context } from "./session-support.ts";
import { deferred } from "./task-support.ts";

/** Open (or reopen) the Harness over `storage` and let it run tasks. */
async function open(storage: ControlledStorage, setup: ChatSetup) {
	const opened = await openChat(storage.reopen(), setup);
	opened.harness.resume();
	return opened;
}

/** Fail the Harness now: nothing more is stored, as when the process dies. */
async function crash(harness: Harness): Promise<void> {
	// `fail()` is internal, so the public type lacks it; every Harness is a `SessionImpl`.
	(harness as unknown as SessionImpl).fail(new Error("crash"));
	await harness.closed;
}

/**
 * The app's tools registry: it records every requestId it is called with. Its first call waits for the harness to die,
 * so the test can kill the run while the tool is in flight; a later call returns.
 */
function appTools() {
	const seen: Array<string | undefined> = [];
	let calls = 0;
	const started = deferred<void>();
	const port: ToolsPort = {
		list: () => [{ name: "app-tool", description: "the app's tool", parameters: { type: "object" } }],
		call: async (_name, _input, options) => {
			seen.push(options?.requestId);
			calls += 1;
			if (calls === 1) {
				started.resolve();
				await new Promise((_, reject) => {
					const signal = options?.signal;
					if (signal === undefined) reject(new Error("no signal"));
					else if (signal.aborted) reject(signal.reason);
					else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
				});
			}
			return "ok";
		},
	};
	return { port, seen, started };
}

describe("the app tools' requestId", () => {
	it("reaches a toolsExtension tool, also after a kill and resume", async () => {
		const storage = new ControlledStorage();
		const setup = chatSetup();
		const { port, seen, started } = appTools();
		setup.registry.install(toolsExtension(port, new Set(["app-tool"])));
		setup.faux.setResponses([
			fauxAssistantMessage([fauxToolCall("app-tool", {}, { id: "c1" })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("done")]),
		]);

		let opened = await open(storage, setup);
		const submission = await opened.root.submit(
			{ type: "input", content: "go", requestId: "req-1" },
			context,
		);
		await started.promise;
		expect(seen).toEqual(["req-1"]);
		await crash(opened.harness);

		opened = await open(storage, setup);
		const settled = await (await opened.harness.submission(submission.id, context))!.wait(context);
		expect(settled.status).toBe("done");
		expect(seen).toEqual(["req-1", "req-1"]);
		expect(textOf((await allEntries(opened.root)).at(-1)?.model?.[0])).toBe("done");
		await opened.harness.close(context);
	});
});
