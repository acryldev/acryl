/**
 * One owner for a shared Program's state: the launcher writes it when an install becomes or uses the Program, and an app's first desktop launch adds the
 * Electron dist it unpacked. The manifest is `program.json` beside `node_modules` (a `sha256.json` from an older launcher is read once); every file under
 * `node_modules` is recorded by size and mtime, the hidden lockfile by content hash, and content hashes are kept only when an older manifest or an explicit
 * verify supplied them, or when a new file is added to an existing baseline.
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Where the Programs live in an ACRYL home. */
export const PROGRAM_DIR = 'program'
export const PROGRAM_MANIFEST = 'program.json'
/** The manifest older launchers write (path -> sha256): read once and migrated, and kept for launchers that only know it. */
export const PROGRAM_LEGACY_MANIFEST = 'sha256.json'
export const PROGRAM_LOCKFILE = '.package-lock.json'

/** A file's size and mtime (ms), the cheap state. */
export type FileStat = [size: number, mtimeMs: number]

/** The Program's cheap state: file sizes and mtimes plus the hidden lockfile's content hash (null when the tree has none). */
export interface ProgramSnapshot {
  readonly lockfile: string | null
  readonly files: Record<string, FileStat>
}

/** The version 2 manifest; `sha256` is the content baseline when one exists. */
export interface ProgramState extends ProgramSnapshot {
  readonly version: 2
  readonly sha256?: Record<string, string>
}

/** A `sha256.json` from an older launcher: path -> content hash, no stats. */
export interface LegacyProgramState {
  readonly version: 1
  readonly sha256: Record<string, string>
}

/** The Program an app's `package.json` asks for: `blends-<version>` from its `@acryldev/blends` range (`^1.7.33`, `~1.7.33`, `1.7.33`), else none. */
export function programOf(folder: string): string | undefined {
  try {
    const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
    }
    const version = /^[\^~]?(\d+\.\d+\.\d+(?:-[\w.]+)?)$/u.exec(
      String(pkg.dependencies?.['@acryldev/blends'] ?? ''),
    )?.[1]
    return version === undefined ? undefined : `blends-${version}`
  } catch {
    return undefined
  }
}

/** `<home>/program/<key>`. */
export function programPath(home: string, key: string): string {
  return join(home, PROGRAM_DIR, key)
}

/** Every file under `root` by size and mtime (ms); symlinks and folders are not files, and the hidden lockfile has its content hash instead. */
export function statsOf(
  root: string,
  base = '',
  into: Record<string, FileStat> = {},
): Record<string, FileStat> {
  for (const entry of readdirSync(join(root, base), { withFileTypes: true })) {
    const path = base === '' ? entry.name : `${base}/${entry.name}`
    if (entry.isDirectory()) statsOf(root, path, into)
    else if (entry.isFile()) {
      if (path === PROGRAM_LOCKFILE) continue
      const stat = statSync(join(root, path))
      into[path] = [stat.size, stat.mtimeMs]
    }
  }
  return into
}

/** Every file under `root` by content, `/`-separated paths from `root`. */
export function hashTree(
  root: string,
  base = '',
  into: Record<string, string> = {},
): Record<string, string> {
  for (const entry of readdirSync(join(root, base), { withFileTypes: true })) {
    const path = base === '' ? entry.name : `${base}/${entry.name}`
    if (entry.isDirectory()) hashTree(root, path, into)
    else if (entry.isFile()) into[path] = hashFile(join(root, path))
  }
  return into
}

export function hashFile(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

/** The Program's cheap state now. */
export function snapshotProgram(nodeModules: string): ProgramSnapshot {
  let lockfile: string | null = null
  try {
    lockfile = hashFile(join(nodeModules, PROGRAM_LOCKFILE))
  } catch {
    lockfile = null
  }
  return { lockfile, files: statsOf(nodeModules) }
}

/** The stored state, a version 1 manifest, or undefined; a corrupt `program.json` falls back to the legacy one when present. */
export function readProgramState(program: string): ProgramState | LegacyProgramState | undefined {
  const current = join(program, PROGRAM_MANIFEST)
  if (existsSync(current)) {
    try {
      const parsed = JSON.parse(readFileSync(current, 'utf8')) as Partial<ProgramState> & {
        version?: number
      }
      if (parsed?.version === 2) {
        return {
          version: 2,
          lockfile: parsed.lockfile ?? null,
          files: parsed.files ?? {},
          sha256: parsed.sha256,
        }
      }
    } catch {
      // A corrupt current manifest is treated as absent; the legacy one, when there, is still a baseline.
    }
  }
  const legacy = join(program, PROGRAM_LEGACY_MANIFEST)
  if (existsSync(legacy)) {
    try {
      return {
        version: 1,
        sha256: JSON.parse(readFileSync(legacy, 'utf8')) as Record<string, string>,
      }
    } catch {
      return undefined
    }
  }
  return undefined
}

/** Write the version 2 state; the manifest sits beside node_modules, so a Program's file seal leaves it writable. */
export function writeProgramState(program: string, state: ProgramState): void {
  writeFileSync(
    join(program, PROGRAM_MANIFEST),
    JSON.stringify({
      version: 2,
      lockfile: state.lockfile,
      files: state.files,
      ...(state.sha256 === undefined ? {} : { sha256: state.sha256 }),
    }),
  )
}

/** Whether the stored stats are exactly the tree's now. */
export function sameStats(
  before: Record<string, FileStat>,
  now: Record<string, FileStat>,
): boolean {
  return (
    Object.keys(before).length === Object.keys(now).length &&
    Object.entries(before).every(
      ([path, stat]) =>
        now[path] !== undefined && now[path][0] === stat[0] && now[path][1] === stat[1],
    )
  )
}

/** Paths whose file was added, removed or changed by stat; what a retire line names. */
export function changedStats(
  before: Record<string, FileStat>,
  now: Record<string, FileStat>,
): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(
    (path) =>
      before[path] === undefined ||
      now[path] === undefined ||
      before[path][0] !== now[path][0] ||
      before[path][1] !== now[path][1],
  )
}

/** Paths whose content hash differs; what a retire line names when a baseline exists. */
export function changedContent(
  before: Record<string, string>,
  now: Record<string, string>,
): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(
    (path) => before[path] !== now[path],
  )
}
