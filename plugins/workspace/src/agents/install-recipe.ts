/**
 * How a known agent is installed without root: the one typed recipe the catalog carries, never a command line.
 * The Host builds every command from a recipe, so a client can only name an agent, not what runs.
 *
 * Layout rule (the agents folder is the host's global npm prefix: `/workspace/.home/.agents` in a WebBoxes box): an npm package lands where
 * `npm install -g` puts it; a pip package lives in `<prefix>/venvs/<name>` with its entry script linked into `<prefix>/bin`; a release binary goes
 * into `<prefix>/bin` after a checksum check. Nothing is written outside the prefix.
 */

export interface NpmRuntime {
  readonly name: string
  readonly version?: string
}

export type InstallRecipe =
  /** `npm install -g <name>` and any pinned runtimes it needs; exact versions pin the install instead of following `latest`. */
  | { readonly kind: 'npm'; readonly name: string; readonly version?: string; readonly runtimes?: readonly NpmRuntime[] }
  /** A venv named after `name` holds the package; `entry` is the script linked into the prefix's `bin`. */
  | { readonly kind: 'pip'; readonly name: string; readonly entry: string }
  /** A pinned release: the file at `url` for this platform, written as the agent's own executable once its sha256 matches. */
  | { readonly kind: 'binary'; readonly version: string; readonly files: Readonly<Record<string, BinaryFile>> }

export interface BinaryArchive {
  readonly format: 'tar.gz'
  /** The file inside the archive, relative to its root: never absolute and never with `..`. */
  readonly member: string
}

export interface BinaryFile {
  readonly url: string
  /** Lower-case hex sha256 of the downloaded file, as the project publishes it. */
  readonly sha256?: string
  /** Lower-case hex sha512 of the downloaded file, when the release publishes SHA-512 instead of SHA-256. */
  readonly sha512?: string
  /** When the download is an archive (the checksum is of the archive bytes), the executable member to unpack from it. */
  readonly archive?: BinaryArchive
}

/** The platform keys a binary recipe may name, as `process.platform-process.arch`. */
export const BINARY_PLATFORMS = ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64'] as const

// Names go into argument lists and file paths: only characters a registry name can have, no leading dot or dash.
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/
const NPM_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z][0-9A-Za-z.-]*)?(?:\+[0-9A-Za-z-]+)?$/
const PIP_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const ENTRY_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const SHA256 = /^[0-9a-f]{64}$/
const SHA512 = /^[0-9a-f]{128}$/
const ARCHIVE_MEMBER = /^(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/

function validArchiveMember(member: string): boolean {
  return ARCHIVE_MEMBER.test(member) && member.split('/').every(part => part !== '' && part !== '.' && part !== '..')
}

/** @throws Error naming what is wrong; catalog recipes are checked at load, so a bad one fails the first test run. */
export function assertInstallRecipe(recipe: InstallRecipe): void {
  if (recipe.kind === 'npm') {
    if (!NPM_NAME.test(recipe.name)) throw new Error(`invalid npm package name: ${recipe.name}`)
    if (recipe.version !== undefined && !NPM_VERSION.test(recipe.version)) throw new Error(`invalid npm version: ${recipe.version}`)
    if (recipe.runtimes !== undefined && recipe.runtimes.length === 0) throw new Error('an npm recipe needs at least one runtime when it names runtimes')
    for (const runtime of recipe.runtimes ?? []) {
      if (!NPM_NAME.test(runtime.name)) throw new Error(`invalid npm runtime name: ${runtime.name}`)
      if (runtime.version !== undefined && !NPM_VERSION.test(runtime.version)) throw new Error(`invalid npm runtime version: ${runtime.version}`)
    }
  } else if (recipe.kind === 'pip') {
    if (!PIP_NAME.test(recipe.name)) throw new Error(`invalid pip package name: ${recipe.name}`)
    if (!ENTRY_NAME.test(recipe.entry)) throw new Error(`invalid entry script: ${recipe.entry}`)
  } else {
    const platforms = Object.keys(recipe.files)
    if (recipe.version.length === 0 || platforms.length === 0) throw new Error('a binary recipe needs a version and at least one platform')
    for (const platform of platforms) {
      const file = recipe.files[platform]
      if (!(BINARY_PLATFORMS as readonly string[]).includes(platform)) throw new Error(`unknown binary platform: ${platform}`)
      if (file === undefined || !file.url.startsWith('https://')) throw new Error(`a binary download must be an https URL (${platform})`)
      const digests = (file.sha256 === undefined ? 0 : 1) + (file.sha512 === undefined ? 0 : 1)
      if (digests !== 1) throw new Error(`a binary recipe needs exactly one published sha256 or sha512 (${platform})`)
      if (file.sha256 !== undefined && !SHA256.test(file.sha256)) throw new Error(`a binary recipe needs the published sha256 (${platform})`)
      if (file.sha512 !== undefined && !SHA512.test(file.sha512)) throw new Error(`a binary recipe needs the published sha512 (${platform})`)
      if (file.archive !== undefined) {
        if (file.archive.format !== 'tar.gz') throw new Error(`unknown binary archive format: ${String(file.archive.format)} (${platform})`)
        if (!validArchiveMember(file.archive.member)) throw new Error(`invalid binary archive member: ${file.archive.member} (${platform})`)
      }
    }
  }
}

/** One line a person can read, for the launcher's "not found" hint. */
export function describeInstall(recipe: InstallRecipe): string {
  if (recipe.kind === 'npm') return `npm install -g ${[recipe.name, ...(recipe.runtimes ?? []).map(runtime => runtime.name)].map((name, index) => { const version = index === 0 ? recipe.version : (recipe.runtimes ?? [])[index - 1]?.version; return version === undefined ? name : `${name}@${version}` }).join(' ')}`
  if (recipe.kind === 'pip') return `pip install ${recipe.name}`
  return `download the ${recipe.version} release`
}
