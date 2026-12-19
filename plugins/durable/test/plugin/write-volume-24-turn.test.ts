// A real 24-turn durable session: 24 submissions and 183 agent steps in all (24 final answers plus 159 tool rounds:
// 15 turns of 7 and 9 turns of 6), driven through Durable and SQLite WAL. This matches the workload of the original
// T106 measurement (59 MB of log for 24 turns / 183 steps, about 0.32 MB a step before the T106 fixes) and reports the
// current log bytes a step. Run with `T106_REPORT=1 npx vitest --run test/plugin/write-volume-24-turn.test.ts`.
import { rmSync, statSync, writeSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, test } from "vitest";
import { createModels, fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "../../src/model/index.ts";
import { Durable } from "../../src/plugin/index.ts";
import { FAUX_MODEL, tempDir, type TestTool } from "./support.ts";

const TURNS = 24;
const STEPS = 183;
const INSTRUCTIONS = "You are the builder agent inside one WebBox. ".repeat(90); // about 4 KB
const BODY = "line of text for the measurement\n".repeat(90); // about 3 KB

/** A step is the 8 commits of its tool round; more would mean a new write on the way. */
const MAX_COMMITS_PER_STEP = 10;
const MAX_LOG_BYTES_PER_STEP = 200_000;

const cleanup: Array<() => void | Promise<void>> = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});

/** Every COMMIT's growth of the write-ahead log, with auto-checkpoint turned off so nothing shrinks it. */
function watchLog(file: string): { readonly commits: number[]; stop(): void } {
	const commits: number[] = [];
	const log = `${file}-wal`;
	const size = (): number => {
		try {
			return statSync(log).size;
		} catch {
			return 0;
		}
	};
	let before = 0;
	const original = DatabaseSync.prototype.exec;
	DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string) {
		if (/wal_autocheckpoint/.test(sql)) return original.call(this, "PRAGMA wal_autocheckpoint = 0");
		const result = original.call(this, sql);
		if (/^\s*COMMIT/i.test(sql)) {
			const now = size();
			commits.push(now - before);
			before = now;
		}
		return result;
	};
	return {
		commits,
		stop() {
			DatabaseSync.prototype.exec = original;
		},
	};
}

describe("a real 24-turn session", () => {
	test(`${TURNS} turns / ${STEPS} steps: log bytes a step`, async () => {
		// A 24-turn session carries more than the faux model's default 128k-token window; keep compaction out of this measurement.
		const faux = fauxProvider({ models: [{ id: "faux-1", name: "Faux Model", contextWindow: 1_000_000, maxTokens: 16_384 }] });
		const models = createModels();
		models.setProvider(faux.provider);
		const tools: Record<string, TestTool> = {
			write_file: {
				description: "Create or overwrite a text file",
				parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } } },
				run: () => "Wrote the file.",
			},
			read_file: {
				description: "Read a text file",
				parameters: { type: "object", properties: { path: { type: "string" } } },
				run: () => BODY,
			},
		};
		const dir = tempDir();
		cleanup.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }));
		const file = join(dir, "s1.sqlite");
		const watch = watchLog(file);
		cleanup.push(() => watch.stop());
		const durable = new Durable({
			dir,
			models: () => models,
			model: FAUX_MODEL,
			instructions: INSTRUCTIONS,
			replaySafe: [],
			maxRetries: 3,
			tools: () => ({
				list: () =>
					Object.entries(tools).map(([name, tool]) => ({
						name,
						description: tool.description,
						parameters: tool.parameters,
					})),
				call: async (name, input) => tools[name]!.run(input),
			}),
		});
		let closed = false;
		cleanup.push(async () => {
			if (!closed) {
				closed = true;
				await durable.close();
			}
		});

		// 183 agent steps over 24 turns: 24 final answers and 159 tool rounds (15 turns of 7 and 9 turns of 6).
		const roundsPerTurn = Array.from({ length: TURNS }, (_, turn) => (turn < 15 ? 7 : 6));
		const rounds = roundsPerTurn.reduce((sum, n) => sum + n, 0);
		expect(rounds + TURNS).toBe(STEPS);
		const responses = [];
		let step = 0;
		for (let turn = 0; turn < TURNS; turn += 1) {
			for (let index = 0; index < roundsPerTurn[turn]!; index += 1) {
				responses.push(
					step % 2 === 0
						? fauxAssistantMessage(
								[fauxToolCall("write_file", { path: `m/long-${step}.txt`, content: BODY })],
								{ stopReason: "toolUse" },
							)
						: fauxAssistantMessage(
								[fauxToolCall("read_file", { path: `m/long-${step - 1}.txt` })],
								{ stopReason: "toolUse" },
							),
				);
				step += 1;
			}
			responses.push(fauxAssistantMessage([fauxText(`Turn ${turn + 1} done.`)]));
		}
		faux.setResponses(responses);

		await durable.open("s1"); // the session's own start is not a step
		const start = watch.commits.length;
		for (let turn = 0; turn < TURNS; turn += 1) {
			const submitted = await durable.submit("s1", {
				content: `Turn ${turn + 1}: inspect and update the workspace.`,
				requestId: `r${turn + 1}`,
				wait: true,
			});
			expect(submitted.status, `turn ${turn + 1}: ${JSON.stringify(submitted)}`).toBe("done");
		}
		const run = watch.commits.slice(start).filter((bytes) => bytes > 0); // a read-only transaction commits too, and appends nothing
		const total = run.reduce((sum, bytes) => sum + bytes, 0);
		watch.stop();
		await durable.close();
		closed = true;
		const sessionBytes = statSync(file).size;
		if (process.env.T106_REPORT)
			writeSync(
				2,
				`${TURNS} turns / ${STEPS} steps: ${run.length} commits (${(run.length / STEPS).toFixed(1)} a step), ${total} bytes of log (${Math.round(total / STEPS)} a step), session file ${sessionBytes} bytes\n`,
			);
		expect(run.length / STEPS).toBeLessThanOrEqual(MAX_COMMITS_PER_STEP);
		expect(total / STEPS).toBeLessThanOrEqual(MAX_LOG_BYTES_PER_STEP);
	}, 120_000);
});
