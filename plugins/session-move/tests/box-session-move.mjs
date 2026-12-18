// Copied verbatim from webboxesai ops/webbox-images/acryl/durable/session-move.mjs at origin/main (merge 82cb39a, spec 030): the check the box runs on an
// imported session file. It is the contract this package writes to; refresh the copy when the box side changes it.
// Moving a durable session between ACRYL on a laptop and this box (spec 030 FR-021 to FR-024). The unit that moves is the session's whole SQLite file: a
// session is ten tables (entries, tasks, submissions, documents, ...), and only the whole file can be resumed. The file is untrusted input: it is checked to
// be exactly the engine's own schema, opened with trusted_schema off and no extensions, scanned for anything shaped like a key, and every open tool call in
// it is marked not to be repeated, whatever it says. Pure file work, no network: the sidecar serves it, the tests run it on a real session.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

export const MAX_SESSION_BYTES = 50 * 1024 * 1024;
export const MAX_BUNDLE_BYTES = 200 * 1024 * 1024;
export const THREAD = /^[A-Za-z0-9_-]{1,80}$/;

/** Opened as the import requires: no extension can load, and nothing in the file's schema is trusted to run. */
function open(path, readOnly) {
  const db = new DatabaseSync(path, { readOnly, allowExtension: false });
  db.exec('PRAGMA trusted_schema = OFF');
  return db;
}

const objects = (db) =>
  db
    .prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")
    .all()
    .map((r) => `${r.type}|${r.name}|${r.tbl_name}|${(r.sql ?? '').replace(/\s+/g, ' ').trim()}`);

/** The schema of a fresh session of this engine: what an imported file must have, exactly (no trigger, view or table more, none less). */
export function schemaOf(path) {
  const db = open(path, true);
  try {
    return { objects: objects(db), version: db.prepare('SELECT version FROM durable_schema').get()?.version };
  } finally {
    db.close();
  }
}

/** Shapes of secrets that must never travel in a session (FR-023): provider keys, our box tokens, private keys, common cloud and git tokens. */
const KEY_SHAPES = [
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'a provider API key (sk-...)'],
  [/\bwbm_[A-Za-z0-9_-]{40,}/, 'a WebBoxes box token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS access key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'a GitHub token'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, 'a Slack token'],
];

/** The first secret-shaped text in any text value of the file, or null. */
export function findKey(db) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
  for (const { name } of tables) {
    for (const row of db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`).iterate()) {
      for (const value of Object.values(row)) {
        if (typeof value !== 'string') continue;
        const hit = KEY_SHAPES.find(([shape]) => shape.test(value));
        if (hit) return { table: name, what: hit[1] };
      }
    }
  }
  return null;
}

export class Refused extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Checks a received file before anything opens it as a session: its size and hash as declared, a sound SQLite file of exactly this engine's schema, no key. */
export function checkSession(path, bytes, declared, reference) {
  if (!Number.isInteger(declared.bytes) || declared.bytes !== bytes.length) throw new Refused('size_mismatch', 'The file is not the size the request says.');
  if (bytes.length > MAX_SESSION_BYTES) throw new Refused('too_large', 'A session is at most 50 MB.');
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== declared.sha256) throw new Refused('hash_mismatch', 'The file is not the one the request names (sha256).');
  let db;
  try {
    db = open(path, true);
    if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') throw new Refused('not_sound', 'The session file is damaged.');
  } catch (error) {
    db?.close();
    if (error instanceof Refused) throw error;
    throw new Refused('not_sqlite', 'That is not a session file.');
  }
  try {
    const got = { objects: objects(db), version: db.prepare('SELECT version FROM durable_schema').get()?.version };
    if (got.version !== reference.version)
      throw new Refused('other_version', `The session is from another version of the engine (schema ${got.version}, this box has ${reference.version}).`);
    if (got.objects.join('\n') !== reference.objects.join('\n'))
      throw new Refused('other_schema', 'The session file holds more or other things than a session: it is refused.');
    const key = findKey(db);
    if (key) throw new Refused('holds_a_key', `The session holds what looks like ${key.what} (in ${key.table}): remove it before moving the session.`);
  } catch (error) {
    if (error instanceof Refused) throw error;
    throw new Refused('other_schema', 'The session file is not this engine’s session.');
  } finally {
    db.close();
  }
  return { sha256: hash };
}

/** Marks every open tool call of an imported session not to be run again (the box decides what it repeats, never the file). Returns how many. */
export function neutralizeReplay(path) {
  const db = open(path, false);
  try {
    const result = db
      .prepare(
        "UPDATE tasks SET record = json_set(record, '$.state.checkpoint.replay', 'unsafe') " +
          "WHERE status <> 'terminal' AND json_extract(record, '$.state.checkpoint.replay') IS NOT NULL " +
          "AND json_extract(record, '$.state.checkpoint.replay') <> 'unsafe'",
      )
      .run();
    return Number(result.changes);
  } finally {
    db.close();
  }
}

/** A consistent copy of a session file (its WAL included), as SQLite makes it within one read: what the way back hands over. */
export function snapshot(path, out) {
  const db = open(path, true);
  try {
    db.exec(`VACUUM INTO '${out.replaceAll("'", "''")}'`);
  } finally {
    db.close();
  }
}

function git(cwd, args) {
  return new Promise((resolve) => {
    const child = spawn('git', ['-C', cwd, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (b) => (out += b));
    child.stderr.on('data', (b) => (err += b));
    child.on('close', (code) => resolve({ code, out, err }));
    child.on('error', (e) => resolve({ code: 127, out, err: e.message }));
  });
}

/**
 * The workspace that goes with the session (FR-021): a git bundle, verified, fetched into a branch `import/<thread>` of the box's repository, never onto the
 * branch the box runs. The laptop commits its uncommitted changes into the bundle first. Returns the branch and the commit.
 */
export async function importBundle(workspace, bundle, thread) {
  if (!THREAD.test(thread)) throw new Refused('bad_thread', 'Not a thread name.');
  const branch = `import/${thread}`;
  if ((await git(workspace, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])).code === 0)
    throw new Refused('branch_exists', `The branch ${branch} exists already.`);
  if ((await git(workspace, ['bundle', 'verify', bundle])).code !== 0)
    throw new Refused('bad_bundle', 'The bundle is not a git bundle this repository can take (missing history or damaged).');
  const heads = (await git(workspace, ['bundle', 'list-heads', bundle])).out.trim().split('\n').filter(Boolean).map((l) => l.split(' ')[1]);
  const head = heads.includes('HEAD') ? 'HEAD' : heads[0];
  if (!head) throw new Refused('bad_bundle', 'The bundle has no branch.');
  const fetched = await git(workspace, ['fetch', '--no-tags', '--no-write-fetch-head', bundle, `${head}:refs/heads/${branch}`]);
  if (fetched.code !== 0) throw new Refused('bad_bundle', `The bundle could not be taken: ${fetched.err.trim().slice(0, 200)}`);
  const commit = (await git(workspace, ['rev-parse', `refs/heads/${branch}`])).out.trim();
  return { branch, commit };
}
