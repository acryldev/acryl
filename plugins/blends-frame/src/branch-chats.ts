/**
 * Which branch each chat was opened on, which chats are open, and who asked each turn of a chat, kept in the app's ACRYL home
 * (`<home>/frame/branch-chats.json`), keyed by the app's folder for branches/open and by the session id for speakers. The frame reads it to list
 * each branch's own chats; without it every chat would look like the checked-out branch's. A chat is open while it has a tab or is on screen
 * (docs/design/blends-frame-mockup.html: the left panel lists only what is open); the rest are closed and wait in the chat's History. The set of
 * open chats is absent until the frame first decides it (an app with many chats opens with only the latest per branch open). Speaker names keep
 * the "Asked by" row and the agent's speaker context after a Host restart. Writes are serialized and atomic, so a frame and its page never read
 * half a file.
 */

import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** The file in the app's ACRYL home (from the `appInstance` service: this package never looks up a home itself). */
export function branchChatsFile(appHome: string): string {
  return join(appHome, 'frame', 'branch-chats.json')
}

/** A chat id to its branch, by the app folder the frame serves. */
type Roots = Record<string, Record<string, string>>

/** The chats that are open, by the app folder; an app folder without an entry has not decided yet. */
type OpenSets = Record<string, string[]>

/** Speaker names by chat session and turn number (as a decimal string in the file). */
type Speakers = Record<string, Record<string, string>>

/** Turns kept per chat in the file; older ones are dropped. */
const SPEAKER_TURNS_LIMIT = 500

interface Contents {
  readonly roots: Roots
  readonly open: OpenSets
  readonly speakers: Speakers
}

/** What the frame reads for an app folder. */
export interface BranchChatsRecord {
  readonly chats: Record<string, string>
  /** The open chats; null until they were first decided. */
  readonly open: string[] | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** The file's words, keeping only what is a map of chat id to a branch name and the lists of open chat ids; anything else reads as nothing recorded. */
export function parseBranchChatsFile(text: string): Contents {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { roots: {}, open: {}, speakers: {} }
  }
  if (!isRecord(value)) return { roots: {}, open: {}, speakers: {} }
  const roots: Roots = {}
  if (isRecord(value.roots)) {
    for (const [root, chats] of Object.entries(value.roots)) {
      if (!isRecord(chats)) continue
      const kept: Record<string, string> = {}
      for (const [id, branch] of Object.entries(chats)) {
        if (typeof branch === 'string' && branch !== '') kept[id] = branch
      }
      roots[root] = kept
    }
  }
  const open: OpenSets = {}
  if (isRecord(value.open)) {
    for (const [root, ids] of Object.entries(value.open)) {
      if (Array.isArray(ids)) open[root] = ids.filter((id): id is string => typeof id === 'string' && id !== '')
    }
  }
  const speakers: Speakers = {}
  if (isRecord(value.speakers)) {
    for (const [session, turns] of Object.entries(value.speakers)) {
      if (session === '' || !isRecord(turns)) continue
      const kept: Record<string, string> = {}
      for (const [turn, name] of Object.entries(turns)) {
        if (/^[1-9][0-9]*$/u.test(turn) && typeof name === 'string' && name !== '') kept[turn] = name
      }
      if (Object.keys(kept).length > 0) speakers[session] = kept
    }
  }
  return { roots, open, speakers }
}

export interface BranchChatsStore {
  /** What is recorded for an app folder; empty when nothing was or the file is unreadable. @throws when the file cannot be read for another reason. */
  read(root: string): Promise<BranchChatsRecord>
  /** Record a chat's branch; an existing record is kept (a chat stays where it was opened). */
  assign(root: string, id: string, branch: string): Promise<void>
  /** Open or close one chat. Before the open chats were first decided, this decides them: the one chat, or none. */
  setOpen(root: string, id: string, open: boolean): Promise<void>
  /** Decide which chats are open, once: a set that already exists is kept (another page decided first). @returns whether this call decided it. */
  initOpen(root: string, ids: readonly string[]): Promise<boolean>
  /** The persisted speaker names of a chat, by turn number as a decimal string. */
  speakerNames(session: string): Promise<Record<string, string>>
  /** Remember who asked one turn of a chat; keeps at most {@link SPEAKER_TURNS_LIMIT} turns per chat. */
  saveSpeaker(session: string, turn: number, name: string): Promise<void>
}

export function createBranchChatsStore(path: string): BranchChatsStore {
  // One file: reads and read-modify-writes take turns, so a write never erases another's entry.
  let tail: Promise<unknown> = Promise.resolve()
  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const run = tail.then(work, work)
    tail = run.catch(() => {})
    return run
  }
  const load = async (): Promise<Contents> => {
    try {
      return parseBranchChatsFile(await readFile(path, 'utf8'))
    } catch (cause) {
      if (typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 'ENOENT') return { roots: {}, open: {}, speakers: {} }
      throw cause
    }
  }
  const save = async (contents: Contents): Promise<void> => {
    await mkdir(dirname(path), { recursive: true })
    const temp = `${path}.${randomBytes(6).toString('hex')}.tmp`
    await writeFile(temp, `${JSON.stringify(contents)}\n`, { encoding: 'utf8', mode: 0o600 })
    await rename(temp, path)
  }
  return {
    read(root) {
      return exclusive(async () => {
        const contents = await load()
        return { chats: { ...contents.roots[root] }, open: contents.open[root] === undefined ? null : [...contents.open[root]] }
      })
    },
    assign(root, id, branch) {
      return exclusive(async () => {
        const contents = await load()
        const chats = contents.roots[root] ?? {}
        if (chats[id] !== undefined) return
        await save({ ...contents, roots: { ...contents.roots, [root]: { ...chats, [id]: branch } } })
      })
    },
    setOpen(root, id, open) {
      return exclusive(async () => {
        const contents = await load()
        const current = contents.open[root] ?? []
        const next = open ? (current.includes(id) ? current : [...current, id]) : current.filter(entry => entry !== id)
        if (contents.open[root] !== undefined && next.length === current.length && next.every((entry, index) => entry === current[index])) return
        await save({ ...contents, open: { ...contents.open, [root]: next } })
      })
    },
    initOpen(root, ids) {
      return exclusive(async () => {
        const contents = await load()
        if (contents.open[root] !== undefined) return false
        await save({ ...contents, open: { ...contents.open, [root]: [...new Set(ids)] } })
        return true
      })
    },
    speakerNames(session) {
      return exclusive(async () => {
        const contents = await load()
        return { ...(contents.speakers[session] ?? {}) }
      })
    },
    saveSpeaker(session, turn, name) {
      return exclusive(async () => {
        if (session === '' || !Number.isInteger(turn) || turn < 1 || name === '') return
        const contents = await load()
        const turns: Record<string, string> = { ...(contents.speakers[session] ?? {}), [String(turn)]: name }
        const keys = Object.keys(turns).sort((a, b) => Number(a) - Number(b))
        for (const old of keys.slice(0, Math.max(0, keys.length - SPEAKER_TURNS_LIMIT))) delete turns[old]
        await save({ ...contents, speakers: { ...contents.speakers, [session]: turns } })
      })
    },
  }
}
