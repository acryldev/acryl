// The durable sessions of one app: one Harness per session id over its own SQLite file, opened lazily, with one writer per
// file (see lock.ts). No Cordis in here: the plugin (index.ts) owns the lifecycle, this owns the sessions and is tested alone.

import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "../kernel/context/index.ts";
import { ConversationBusy } from "../errors.ts";
import { Harness } from "../harness/harness.ts";
import { InboxDoc } from "../harness/inbox.ts";
import { LiveDoc } from "../harness/live.ts";
import { createRegistry } from "../harness/registry.ts";
import type { Conversation, ConversationWatch, ModelRef, Wake } from "../harness/types.ts";
import { idFromNumber } from "../ids.ts";
import type { EntryId, EntryRecord, Report } from "../types.ts";
import type { Models } from "../model/models.ts";
import { openNodeSqliteStorage } from "../storage/sqlite/node.ts";
import { acquireWriterLock, type WriterLock } from "./lock.ts";
import { TOOLS_EXTENSION, type ToolsPort, toolsExtension } from "./tools.ts";

const BG = BACKGROUND_CONTEXT;

/** A session id is a file name: letters, digits, `_`, `-` and `.`, not starting with `.`. */
const SESSION_ID = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/;

export class InvalidSessionId extends Error {
	override readonly name = "InvalidSessionId";
	constructor(id: string) {
		super(`invalid session id ${JSON.stringify(id)}: use up to 64 letters, digits, "_", "-" or "."`);
	}
}

/** Who sends an input or stops a run. The caller asserts it: the box's gateway authenticates the person or agent. */
export interface Actor {
	readonly id: string;
	readonly name?: string;
	readonly kind?: "person" | "agent";
}

export type WhenBusy = "queue" | "steer" | "reject";

export interface SubmitRequest {
	/** The same id is the same input (idempotent). Absent: a fresh id, so a retry is NOT deduplicated. */
	readonly requestId?: string;
	readonly content: string;
	readonly sender?: Actor;
	/** `queue` (default): a follow-up in arrival order. `steer`: joins the running turn. `reject`: refused while busy. */
	readonly whenBusy?: WhenBusy;
	/** Resolve once the input's run has settled instead of once it is admitted. */
	readonly wait?: boolean;
}

export interface SubmitResult {
	readonly submissionId: number;
	readonly requestId: string;
	readonly status: "queued" | "placed" | "done" | "unanswered";
	readonly reason?: string;
}

/** The input is refused because the session is busy and the sender asked not to queue (`whenBusy: "reject"`). */
export class SessionBusy extends Error {
	override readonly name = "SessionBusy";
	readonly sessionId: string;
	constructor(sessionId: string) {
		super(`session ${sessionId} is busy`);
		this.sessionId = sessionId;
	}
}

export interface Viewer {
	readonly viewer: string;
	readonly label?: string;
	readonly since: string;
	/** Open streams of this viewer. */
	readonly connections: number;
}

/** What a watcher receives. */
export interface WatchSink {
	entry(entry: EntryRecord): void;
	presence(viewers: readonly Viewer[]): void;
	/** The service is closing or the session was closed. */
	end(): void;
}

export interface WatchOptions {
	/** Entries after this id; 0 (default) is the whole transcript. */
	readonly after?: number;
	readonly viewer: string;
	readonly label?: string;
}

export interface InboxEntry {
	readonly id: number;
	readonly mode: "steer" | "followUp" | "write";
	readonly sender?: string;
	readonly content?: unknown;
}

export interface SessionStatus {
	readonly id: string;
	readonly running: boolean;
	readonly queued: number;
	readonly viewers: readonly Viewer[];
	/** When this session next needs a running process (spec 030 pieces 9 and 10). */
	readonly wake: Wake;
	readonly lastEntry: number;
}

export interface DurableDeps {
	readonly dir: string;
	readonly models: () => Models;
	readonly model: ModelRef;
	readonly instructions?: string;
	readonly replaySafe: readonly string[];
	readonly maxRetries: number;
	/** The app's tool registry, read at each submit so tools added or removed since are seen. */
	readonly tools?: () => ToolsPort | undefined;
	/** A failure that does not fail the call that met it (a hook, a task, a watcher's read). */
	readonly report?: (error: unknown) => void;
}

interface Subscriber {
	readonly sink: WatchSink;
	readonly viewer: string;
	readonly label: string | undefined;
	readonly since: string;
	cursor: number;
	pumping: boolean;
	dirty: boolean;
}

interface Session {
	readonly id: string;
	readonly harness: Harness;
	readonly root: Conversation;
	readonly lock: WriterLock;
	readonly subscribers: Set<Subscriber>;
	watch?: ConversationWatch;
}

export class Durable {
	readonly #deps: DurableDeps;
	readonly #registry = createRegistry();
	readonly #replaySafe: ReadonlySet<string>;
	readonly #sessions = new Map<string, Promise<Session>>();
	readonly #ready = new Map<string, Session>();
	#closed = false;

	constructor(deps: DurableDeps) {
		this.#deps = deps;
		this.#replaySafe = new Set(deps.replaySafe);
	}

	/** Open (or create) the session `id` for writing. Throws `WriterLocked` when another process holds it. */
	open(id: string): Promise<Session> {
		if (this.#closed) return Promise.reject(new Error("the durable service is closed"));
		if (!SESSION_ID.test(id)) return Promise.reject(new InvalidSessionId(id));
		let session = this.#sessions.get(id);
		if (session === undefined) {
			session = this.#openFresh(id);
			this.#sessions.set(id, session);
			// A failed open leaves nothing behind: the next call tries again.
			session.then(
				(opened) => this.#ready.set(id, opened),
				() => this.#sessions.delete(id),
			);
		}
		return session;
	}

	/**
	 * Open every session file in the folder, which resumes whatever a killed process left running. A session that cannot be
	 * opened (another process holds it) is reported and skipped; the rest still open.
	 * shortcut: opens every session file at start, fine for a box with a few sessions; open only those with live work when one holds hundreds.
	 */
	async resumeAll(): Promise<void> {
		let names: string[];
		try {
			names = await readdir(this.#deps.dir);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
			throw error;
		}
		const ids = names.filter((name) => name.endsWith(".sqlite")).map((name) => name.slice(0, -".sqlite".length));
		await Promise.all(ids.filter((id) => SESSION_ID.test(id)).map((id) => this.open(id).catch((error) => this.#deps.report?.(error))));
	}

	async #openFresh(id: string): Promise<Session> {
		const file = join(this.#deps.dir, `${id}.sqlite`);
		const lock = acquireWriterLock(file);
		try {
			const storage = await openNodeSqliteStorage(file);
			this.#syncTools();
			const harness = await Harness.open(
				storage,
				{
					models: this.#deps.models,
					registry: this.#registry,
					settings: { retry: { maxRetries: this.#deps.maxRetries } },
					...(this.#deps.report === undefined ? {} : { onReport: (report: Report) => this.#deps.report?.(report.error) }),
				},
				BG,
			);
			try {
				const root = await harness.root(BG, {
					agent: {
						model: this.#deps.model,
						...(this.#deps.instructions === undefined ? {} : { instructions: this.#deps.instructions }),
					},
				});
				// Continue what a killed process left running; the model is told about a tool that may have partly run.
				harness.resume();
				return { id, harness, root, lock, subscribers: new Set() };
			} catch (error) {
				await harness.close(BG).catch(() => {});
				throw error;
			}
		} catch (error) {
			lock.release();
			throw error;
		}
	}

	/** Install the app's current tools as one extension (a replaced extension is published to every open Harness). */
	#syncTools(): void {
		const port = this.#deps.tools?.();
		if (port === undefined) this.#registry.uninstall({ name: TOOLS_EXTENSION });
		else this.#registry.install(toolsExtension(port, this.#replaySafe));
	}

	async submit(id: string, request: SubmitRequest): Promise<SubmitResult> {
		const session = await this.open(id);
		this.#syncTools();
		const requestId = request.requestId ?? randomUUID();
		const { sender } = request;
		const mode = request.whenBusy ?? "queue";
		let submission;
		try {
			submission = await session.root.submit(
				{
					type: "input",
					requestId,
					content: sender === undefined ? request.content : `${sender.name ?? sender.id}: ${request.content}`,
					whenBusy: mode === "queue" ? "followUp" : mode,
					entry: {
						kind: "chat.mention",
						data: {
							author: sender?.id ?? "anonymous",
							...(sender?.name === undefined ? {} : { name: sender.name }),
							...(sender?.kind === undefined ? {} : { kind: sender.kind }),
							text: request.content,
						},
					},
				},
				BG,
			);
		} catch (error) {
			if (error instanceof ConversationBusy) throw new SessionBusy(id);
			throw error;
		}
		const record = request.wait === true ? await submission.wait(BG) : await submission.status(BG);
		return {
			submissionId: Number(submission.id),
			requestId,
			status: record.status,
			...("reason" in record && typeof record.reason === "string" ? { reason: record.reason } : {}),
		};
	}

	/** Stop the current run and withdraw the queued inputs. The actor is committed first, so the transcript names who stopped it. */
	async abort(id: string, actor?: Actor): Promise<{ stoppedBy: string }> {
		const session = await this.open(id);
		const stoppedBy = actor?.id ?? "unknown";
		await session.root.submit({ type: "write", entry: { kind: "app.stopped", data: { by: stoppedBy } } }, BG);
		await session.root.abort(BG);
		return { stoppedBy };
	}

	/** Committed entries after `after`, oldest first. */
	async entries(id: string, after = 0, limit = 200): Promise<EntryRecord[]> {
		const session = await this.open(id);
		const page = await session.root.entries(
			{ minEntryId: idFromNumber<EntryId>(after + 1), order: "ascending" },
			limit,
			undefined,
			BG,
		);
		return [...page.items];
	}

	async inbox(id: string): Promise<InboxEntry[]> {
		const session = await this.open(id);
		const state = await session.harness.snapshot(InboxDoc, session.root.id, BG);
		return (state?.items ?? []).map((item) => {
			const entry = "entry" in item && item.entry !== undefined ? (item.entry as { data?: { author?: unknown } }) : undefined;
			const author = entry?.data?.author;
			return {
				id: Number(item.id),
				mode: item.mode,
				...(typeof author === "string" ? { sender: author } : {}),
				...("content" in item ? { content: item.content } : {}),
			};
		});
	}

	async status(id: string): Promise<SessionStatus> {
		const session = await this.open(id);
		const [live, inbox, last] = await Promise.all([
			session.harness.snapshot(LiveDoc, session.root.id, BG),
			session.harness.snapshot(InboxDoc, session.root.id, BG),
			session.root.entries({ order: "descending" }, 1, undefined, BG),
		]);
		return {
			id,
			running: live?.run !== undefined,
			queued: inbox?.items.length ?? 0,
			viewers: this.#viewers(session),
			wake: session.harness.wake(),
			lastEntry: Number(last.items[0]?.id ?? 0),
		};
	}

	/** Who is watching: one row per viewer id, from the open streams. Never what they type before they send it. */
	presence(id: string): readonly Viewer[] {
		const open = this.#ready.get(id);
		return open === undefined ? [] : this.#viewers(open);
	}

	#viewers(session: Session): readonly Viewer[] {
		const byViewer = new Map<string, { label: string | undefined; since: string; connections: number }>();
		for (const subscriber of session.subscribers) {
			const known = byViewer.get(subscriber.viewer);
			if (known === undefined)
				byViewer.set(subscriber.viewer, { label: subscriber.label, since: subscriber.since, connections: 1 });
			else known.connections++;
		}
		return [...byViewer].map(([viewer, v]) => ({
			viewer,
			since: v.since,
			connections: v.connections,
			...(v.label === undefined ? {} : { label: v.label }),
		}));
	}

	/**
	 * Watch the session: every committed entry after `options.after`, then each new one as its commit lands (in process, from
	 * the Harness's own watch: no polling). Returns the function that stops watching. The viewer is present until then.
	 */
	async watch(id: string, sink: WatchSink, options: WatchOptions): Promise<() => void> {
		const session = await this.open(id);
		const subscriber: Subscriber = {
			sink,
			viewer: options.viewer,
			label: options.label,
			since: new Date().toISOString(),
			cursor: options.after ?? 0,
			pumping: false,
			dirty: false,
		};
		session.subscribers.add(subscriber);
		if (session.watch === undefined) {
			const watch = await session.root.watch(BG);
			session.watch = watch;
			watch.start(async (call) => {
				if (call.kind === "value") for (const each of session.subscribers) void this.#pump(session, each);
			});
		}
		this.#announce(session);
		await this.#pump(session, subscriber);
		return () => {
			if (!session.subscribers.delete(subscriber)) return;
			this.#announce(session);
		};
	}

	#announce(session: Session): void {
		const viewers = this.#viewers(session);
		for (const subscriber of session.subscribers) subscriber.sink.presence(viewers);
	}

	/** Send a subscriber what is committed past its cursor; commits that land meanwhile are folded into the same loop. */
	async #pump(session: Session, subscriber: Subscriber): Promise<void> {
		if (subscriber.pumping) {
			subscriber.dirty = true;
			return;
		}
		subscriber.pumping = true;
		try {
			do {
				subscriber.dirty = false;
				for (;;) {
					const page = await session.root.entries(
						{ minEntryId: idFromNumber<EntryId>(subscriber.cursor + 1), order: "ascending" },
						100,
						undefined,
						BG,
					);
					for (const entry of page.items) {
						subscriber.sink.entry(entry);
						subscriber.cursor = Number(entry.id);
					}
					if (page.items.length < 100) break;
				}
			} while (subscriber.dirty);
		} catch (error) {
			// The session closed under the pump (service disposal): the watcher is ended by `close()`.
			if (!this.#closed) this.#deps.report?.(error);
		} finally {
			subscriber.pumping = false;
		}
	}

	/** End every watcher and close every session (the Harness waits out its commits), then release the writer locks. */
	async close(): Promise<void> {
		this.#closed = true;
		const opened = await Promise.allSettled([...this.#sessions.values()]);
		this.#sessions.clear();
		this.#ready.clear();
		for (const result of opened) {
			if (result.status !== "fulfilled") continue;
			const session = result.value;
			for (const subscriber of session.subscribers) subscriber.sink.end();
			session.subscribers.clear();
			await session.watch?.stop().catch(() => {});
			await session.harness.close(BG).catch(() => {});
			session.lock.release();
		}
	}
}
