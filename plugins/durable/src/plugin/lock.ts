// One writer per session file. pi-durable has no cross-process lock, and two processes writing one SQLite session corrupt
// it. The lock is an exclusive SQLite transaction held open on a sidecar file `<session>.lock`: the operating system owns it,
// so it is released when the holder exits, crashes or is killed (no stale lock file to judge), and a second opener, in
// another process or in this one, is refused at once. Readers never touch it: a read-only Harness opens the session file.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export class WriterLocked extends Error {
	override readonly name = "WriterLocked";
	readonly file: string;
	/** Who holds it, from the note the holder wrote beside the lock (best effort: absent when it could not be read). */
	readonly holder: { readonly pid: number; readonly since: string } | undefined;
	constructor(file: string, holder?: { readonly pid: number; readonly since: string }) {
		super(
			`session ${file} already has a writer${holder === undefined ? "" : ` (pid ${holder.pid} since ${holder.since})`}; ` +
				"open it read-only or stop the other process",
		);
		this.file = file;
		this.holder = holder;
	}
}

export interface WriterLock {
	release(): void;
}

const noteOf = (lockFile: string): string => `${lockFile}.holder`;

/** Take the writer lock of the session file `sessionFile`, or throw `WriterLocked`. */
export function acquireWriterLock(sessionFile: string): WriterLock {
	const lockFile = `${sessionFile}.lock`;
	mkdirSync(dirname(lockFile), { recursive: true });
	const database = new DatabaseSync(lockFile, { timeout: 0 });
	try {
		database.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE");
	} catch (error) {
		database.close();
		if (!/locked|busy/i.test((error as Error).message)) throw error;
		let holder: WriterLocked["holder"];
		try {
			holder = JSON.parse(readFileSync(noteOf(lockFile), "utf8"));
		} catch {
			// no readable note: the error says so by omission
		}
		throw new WriterLocked(sessionFile, holder);
	}
	try {
		writeFileSync(noteOf(lockFile), JSON.stringify({ pid: process.pid, since: new Date().toISOString() }));
	} catch {
		// the note only improves an error message
	}
	return {
		release() {
			try {
				database.exec("ROLLBACK");
			} finally {
				database.close();
			}
		},
	};
}
