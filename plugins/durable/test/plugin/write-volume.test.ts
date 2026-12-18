// What a step of a run costs the disk (T106). A durable box was measured writing about 0.32 MB a step; the cause was not the size of what a step stores (about 21 KB
// of statement parameters a step in this run) but the write-ahead log appending WHOLE PAGES for every commit: a step is 8 commits, and a commit that stores a
// few hundred bytes dirties a page for each table and index it touches. This pins the log a 40-step run appends, the pages one task write costs, and the
// pages a latest-only document's base update costs (one table page in place, not a delete and an insert through both revision indexes).
//
// Run `T106_REPORT=1 npx vitest --run test/plugin/write-volume.test.ts` to print what each kind of commit appended.
import { rmSync, statSync, writeSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, test } from "vitest";
import { BACKGROUND_CONTEXT } from "../../src/kernel/context/index.ts";
import type { JsonValue } from "../../src/kernel/json.ts";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "../../src/model/index.ts";
import { Durable } from "../../src/plugin/index.ts";
import { openNodeSqliteDatabase } from "../../src/storage/sqlite/node.ts";
import { SqliteStorage } from "../../src/storage/sqlite/storage.ts";
import { idFromNumber } from "../../src/ids.ts";
import type { ConversationId, DocumentId, StorageWrite, TaskId, TaskRecord } from "../../src/types.ts";
import { FAUX_MODEL, fauxModels, tempDir, type TestTool } from "./support.ts";

const STEPS = 40;
const INSTRUCTIONS = "You are the builder agent inside one WebBox. ".repeat(90); // about 4 KB, as a box's own system prompt
const BODY = "line of text for the measurement\n".repeat(90); // about 3 KB, a written or read file

/** What a 40-step run may append to the log, a step. Measured: 185,000 after the base-in-place fix (210,000 after the first T106 fix; 318,000 before it). */
const MAX_LOG_BYTES_PER_STEP = 200_000;
/** A step is 8 commits (a model call and a tool call, each task written as it changes state); more would mean a new write on the way. */
const MAX_COMMITS_PER_STEP = 9;

const cleanup: Array<() => void | Promise<void>> = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});

/** The log of a database as it grows: every `COMMIT` records how many bytes the log grew by, and the checkpoint is turned off so nothing shrinks it. */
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

describe("what a step costs the disk", () => {
	test(`a ${STEPS}-step run appends at most ${MAX_LOG_BYTES_PER_STEP} bytes of log a step (185,000 measured; 210,000 after the first T106 fix; 318,000 before it), in at most ${MAX_COMMITS_PER_STEP} commits`, async () => {
		const models = fauxModels();
		const tools: Record<string, TestTool> = {
			write_file: { description: "Create or overwrite a text file", parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } } }, run: () => "Wrote the file." },
			read_file: { description: "Read a text file", parameters: { type: "object", properties: { path: { type: "string" } } }, run: () => BODY },
		};
		const dir = tempDir();
		cleanup.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }));
		const watch = watchLog(join(dir, "s1.sqlite"));
		cleanup.push(() => watch.stop());
		const durable = new Durable({
			dir,
			models: () => models.models,
			model: FAUX_MODEL,
			instructions: INSTRUCTIONS,
			replaySafe: [],
			maxRetries: 3,
			tools: () => ({
				list: () => Object.entries(tools).map(([name, tool]) => ({ name, description: tool.description, parameters: tool.parameters })),
				call: async (name, input) => tools[name]!.run(input),
			}),
		});
		cleanup.push(() => durable.close());
		models.faux.setResponses([
			...Array.from({ length: STEPS }, (_, i) =>
				i % 2 === 0
					? fauxAssistantMessage([fauxToolCall("write_file", { path: `m/long-${i}.txt`, content: BODY })], { stopReason: "toolUse" })
					: fauxAssistantMessage([fauxToolCall("read_file", { path: `m/long-${i - 1}.txt` })], { stopReason: "toolUse" }),
			),
			fauxAssistantMessage([fauxText("Done.")]),
		]);
		await durable.open("s1"); // the session's own start is not a step
		const start = watch.commits.length;
		const submitted = await durable.submit("s1", { content: "LONG run", requestId: "r1", wait: true });
		expect(submitted.status).toBe("done");
		expect((await durable.entries("s1", 0, 500)).length).toBeGreaterThanOrEqual(2 * STEPS); // each step stored its model turn and its tool result
		const run = watch.commits.slice(start).filter((bytes) => bytes > 0); // a read-only transaction commits too, and appends nothing
		const total = run.reduce((n, bytes) => n + bytes, 0);
		if (process.env.T106_REPORT) writeSync(2, `${STEPS} steps: ${run.length} commits (${(run.length / STEPS).toFixed(1)} a step), ${total} bytes of log (${Math.round(total / STEPS)} a step)\n`);
		expect(run.length / STEPS).toBeLessThanOrEqual(MAX_COMMITS_PER_STEP);
		expect(total / STEPS).toBeLessThanOrEqual(MAX_LOG_BYTES_PER_STEP);
	}, 60_000);
});

describe("what a latest-only document update costs the log", () => {
	const PAGE = 4096;

	it("updates the stored base row in place: one table page, not a delete and an insert through both revision indexes", async () => {
		const dir = await mkdtemp(join(tmpdir(), "durable-write-volume-doc-"));
		cleanup.push(() => rm(dir, { recursive: true, force: true }));
		const file = join(dir, "storage.sqlite");
		const db = await openNodeSqliteDatabase(file, { walAutoCheckpointPages: 0 });
		const storage = await SqliteStorage.open(db);
		cleanup.push(() => storage.close(BACKGROUND_CONTEXT));
		let before = statSync(`${file}-wal`).size;
		const grew = () => {
			const now = statSync(`${file}-wal`).size;
			const pages = Math.round((now - before) / PAGE);
			before = now;
			return pages;
		};
		const id = idFromNumber<DocumentId>(50);
		// A latest-only document, as pi.live and pi.usage are: its base is checkpointed on many commits.
		await storage.commit(
			[[{ type: "document.create", record: { id, kind: "latest", scope: { kind: "session" } }, content: { kind: "base", version: 1, value: { count: 0 } } }]],
			() => {},
			BACKGROUND_CONTEXT,
		);
		const created = grew();
		const changed: number[] = [];
		for (let count = 1; count <= 3; count += 1) {
			await storage.commit(
				[[{ type: "document.change", id, content: { kind: "base", version: 1, value: { count } } }]],
				() => {},
				BACKGROUND_CONTEXT,
			);
			changed.push(grew());
		}
		process.env.T106_REPORT && writeSync(2, `pages: latest-only base change ${changed.join(",")} (create ${created})\n`);
		expect(Math.max(...changed)).toBeLessThanOrEqual(2); // the revision table's page and the commit counter
		expect(await storage.document(id, "current", BACKGROUND_CONTEXT)).toMatchObject({ value: { count: 3 }, deltasSinceBase: 0 });
		const revisions = new DatabaseSync(file, { readOnly: true });
		try {
			expect(revisions.prepare("SELECT count(*) AS n FROM document_revisions WHERE document_id = ?").get(id)).toEqual({ n: 1 });
		} finally {
			revisions.close();
		}
	});
});

describe("what a task write costs the log", () => {
	const PAGE = 4096;
	const state = (status: "pending" | "running" | "terminal") =>
		status === "terminal" ? ({ status, outcome: { kind: "returned", value: 1 } } as const) : ({ status, checkpoint: { phase: "ready" } } as const);

	async function open(): Promise<{ storage: SqliteStorage; grew(): number; dir: string }> {
		const dir = await mkdtemp(join(tmpdir(), "durable-write-volume-"));
		cleanup.push(() => rm(dir, { recursive: true, force: true }));
		const file = join(dir, "storage.sqlite");
		const db = await openNodeSqliteDatabase(file, { walAutoCheckpointPages: 0 });
		const storage = await SqliteStorage.open(db);
		cleanup.push(() => storage.close(BACKGROUND_CONTEXT));
		let before = 0;
		const size = () => statSync(`${file}-wal`).size;
		before = size();
		return {
			storage,
			dir,
			grew() {
				const now = size();
				const bytes = now - before;
				before = now;
				return bytes;
			},
		};
	}

	const task = (id: number, changes: Partial<TaskRecord<JsonValue, JsonValue, JsonValue>> & { status?: "pending" | "running" | "terminal" } = {}): StorageWrite => {
		const { status = "running", ...rest } = changes;
		return {
			type: "task",
			value: {
				id: idFromNumber<TaskId<JsonValue>>(id),
				conversationId: idFromNumber<ConversationId>(1),
				kind: "t.one",
				version: 1,
				input: { value: 1 },
				state: state(status),
				background: false,
				abortRequested: false,
				...rest,
			} as TaskRecord<JsonValue, JsonValue, JsonValue>,
		};
	};

	test("a task whose record alone changes costs 2 pages, a status change 3, and each lands as written (before T106 every write was 7 or more)", async () => {
		const { storage, grew } = await open();
		const commit = async (write: StorageWrite) => {
			expect((await storage.commit([[write]], () => {}, BACKGROUND_CONTEXT)).stored).toBe(1);
			return Math.round(grew() / PAGE);
		};
		await commit({ type: "conversation", value: { id: idFromNumber<ConversationId>(1) } });
		// a new row: its table page and the five indexes, the record id and the counter (the same before and after T106)
		expect(await commit(task(7, { status: "pending" }))).toBeLessThanOrEqual(9);
		const recordOnly = await commit(task(7, { status: "pending", input: { value: 2 } }));
		const status = await commit(task(7, { status: "running" }));
		const abort = await commit(task(7, { status: "running", abortRequested: true }));
		process.env.T106_REPORT && writeSync(2, `pages: recordOnly ${recordOnly} status ${status} abort ${abort}\n`);
		expect(recordOnly).toBeLessThanOrEqual(2); // its row, and the commit counter every commit updates
		expect(status).toBeLessThanOrEqual(3); // and the entry of the status index
		// a column the narrow writes leave out (here the abort flag, an indexed column) still lands, through the full write
		expect(abort).toBeLessThanOrEqual(8);
		const stored = await storage.task(idFromNumber<TaskId<JsonValue>>(7), BACKGROUND_CONTEXT);
		expect(stored).toMatchObject({ state: { status: "running" }, abortRequested: true, input: { value: 1 } });
	});
});
