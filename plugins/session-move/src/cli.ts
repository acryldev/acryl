/**
 * `acryl cloud`: move an ACRYL agent session (a DSH session) to a WebBoxes box and back, from a terminal. A thin layer over this package's own moves
 * (prepareMoveToBox, sendSessionToBox, bundleWorkspace, sendWorkspaceToBox, watchBox, resumeInBox, messageInBox, takeBackFromBox); it adds no move logic.
 *
 * The person's WebBoxes access token is read once and used only as the `Authorization: Bearer` header. Every line this prints passes through
 * {@link redact}, so the token cannot reach a terminal, a log or an error even by accident.
 */

import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { parseArgs } from 'node:util'
import { acrylRoot, personHome } from '@acryldev/instance/home'
import { Context } from '@deepseek-ai/cordis'
import JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import type { PersistenceLike } from './dsh-session.ts'
import { CONTINUE_TEXT, planMove } from './plan.ts'
import { type OwnerLike, prepareMoveToBox } from './prepare.ts'
import { type SendTarget, sendSessionToBox, sendWorkspaceToBox, THREAD } from './send.ts'
import { attach } from './attach.ts'
import { takeBackFromBox } from './take-back.ts'
import { type BoxEvent, messageInBox, resumeInBox, watchBox } from './watch.ts'
import { bundleWorkspace, WorkspaceError } from './workspace.ts'

/** What the CLI needs from its surroundings; the bin passes the process's, a test passes its own. */
export interface CliIo {
  readonly env: Readonly<Record<string, string | undefined>>
  readonly platform: NodeJS.Platform
  readonly out: (line: string) => void
  readonly err: (line: string) => void
  /** The person can answer a question (a terminal on both ends). */
  readonly tty: boolean
  readonly ask: (question: string) => Promise<string>
  readonly fetch: SendTarget['fetch']
  /** Ends a watch, as Ctrl+C does. */
  readonly signal?: AbortSignal
}

const DEFAULT_BASE = 'https://webboxes.ai'
const TOKEN_URL = 'webboxes.ai, your account Settings, Access tokens'
/** The model a moved session continues with in the box (the durable engine's own default). */
const DEFAULT_BOX_MODEL = 'deepseek/deepseek-flash'
/** The model DSH names on the turns the box ran, when they come back. */
const DEFAULT_BACK_MODEL = 'deepseek-official/deepseek-v4-flash'

/** A problem the person can act on: its message is the whole output. */
class CliError extends Error {
  override readonly name = 'CliError'
  /** 1: it could not be done. 2: the words on the command line were not understood. */
  constructor(
    message: string,
    readonly code: 1 | 2 = 1,
  ) {
    super(message)
  }
}

const TOOL = 'acryl-session-move'

const HELP = `Move an ACRYL agent session to a WebBoxes box and back.

Usage: acryl cloud <command> [options]      (the same as: ${TOOL} <command> [options])

Commands:
  list                    the sessions on this computer: which can move, and why not
  send <session-id> --box <box-id>     move a session (and, with --project <folder>, its project folder) to a box
  message <session-id> "<text>" --box <box-id>   give the moved session its next message; the turn runs in the box
  watch <session-id> --box <box-id>    watch the box run the session; Ctrl+C stops watching only
  resume <session-id> --box <box-id>   open the session in the box so it goes on running there
  back <session-id> --box <box-id>     take the session back: the box's new turns are added here
  attach --box <box-id> [--agent claude|codex|pi|<command>] [--share session] [-- <agent options>]
                          run your own coding agent here and show the box's team it is attached (also: acryl attach)

Options for every command:
  --sessions <folder>     where the sessions are (default: $DSH_HOME/sessions, else <ACRYL home>/.dsh/sessions)
  -h, --help              this help; "acryl cloud <command> --help" for one command

Your WebBoxes access token: set WEBBOXES_TOKEN, or save it in <your home>/.secure-storage/webboxes/token.
Make one at ${TOKEN_URL}. The server is WEBBOXES_URL (default ${DEFAULT_BASE}).
The token is only ever sent to the server, as a header; it is never printed.
`

const COMMAND_HELP: Readonly<Record<string, string>> = {
  list: `acryl cloud list [--sessions <folder>]

Lists the sessions: id, title if it has one, size, and whether it can move to a box.
For one that cannot, the reasons are shown as counts (nothing from the conversation is printed).
`,
  send: `acryl cloud send <session-id> --box <box-id> [--project <folder>] [--model provider/modelId] [--yes-remove-keys] [--sessions <folder>]

Moves the session to the box. The session must not be open in a window or another process.
  --box <box-id>        the box to move it to (its id from webboxes.ai)
  --project <folder>    the project folder to send with it (a git repository; uncommitted changes go too).
                        Without it, the folder the session was started in is sent when it exists.
  --model <provider/id> the model the session continues with in the box (default ${DEFAULT_BOX_MODEL})
  --yes-remove-keys     agree that anything that looks like a key is removed from the copy that is sent.
                        On a terminal you are asked instead; without a terminal this flag is required when keys are found.
Your local session is not changed. Needs a token that can write.
`,
  message: `acryl cloud message <session-id> "<text>" --box <box-id> [--message-id <id>]

Sends the session its next message. The box runs the turn; this command does not wait for it: "acryl cloud watch" follows it.
Refused while the box runs another turn. Needs a token that can write.
  --message-id <id>     repeat a message whose answer was lost: the same id never runs twice. The command prints the one to use.
`,
  watch: `acryl cloud watch <session-id> --box <box-id>

Prints one line for each event the box reports while it runs the session. Ctrl+C stops watching; the box keeps running.
A token that can read is enough.
`,
  resume: `acryl cloud resume <session-id> --box <box-id>

Opens the session in the box, which makes it go on running there. Only while the box holds the session.
`,
  attach: `acryl attach --box <box-id> [--agent claude|codex|pi|<command>] [--share session [--share-results]] [-- <agent options>]

Runs your coding agent in this terminal (default claude) and shows the box's team that it is attached: "Alex · Claude Code · working".
The agent stays yours (your login, your subscription); the team sees only that it is attached, its name and what it is doing, never its
conversation. Claude Code reports working, waiting for you and idle itself; other agents show as attached. When the agent exits it is detached.
A token that can read is enough.

--share session   (Claude Code) also show its session, read-only, to the people in the box with Prompt access or more: what you ask, what it
                  answers, one line per tool call. Secrets in known shapes are hidden; anything else you paste is shared. The box keeps it
                  in memory only, until the agent leaves.
--share-results   with --share session, tool output too (each cut to 4000 characters).
`,
  back: `acryl cloud back <session-id> --box <box-id> [--model provider/modelId] [--sessions <folder>]

Takes the session back: the box lets it go, its copy is saved on this computer, and the turns it ran are added to the local session.
  --model <provider/id> the model DSH records on those turns (default ${DEFAULT_BACK_MODEL})
Needs a token that can write.
`,
}

/** Every token-shaped secret this run knows is replaced before a line is printed. */
function redactor(secrets: string[]): (line: string) => string {
  return (line) =>
    secrets.reduce(
      (text, secret) => (secret === '' ? text : text.replaceAll(secret, '[token]')),
      line,
    )
}

function modelOf(text: string, what: string): { provider: string; model: string } {
  const slash = text.indexOf('/')
  if (slash < 1 || slash === text.length - 1)
    throw new CliError(`${what} is provider/modelId, for example ${DEFAULT_BOX_MODEL}`)
  return { provider: text.slice(0, slash), model: text.slice(slash + 1) }
}

function readToken(io: CliIo): string {
  const fromEnv = io.env.WEBBOXES_TOKEN?.trim()
  if (fromEnv) return fromEnv
  const file = join(personHome(io.env, io.platform), '.secure-storage', 'webboxes', 'token')
  try {
    const fromFile = readFileSync(file, 'utf8').trim()
    if (fromFile) return fromFile
  } catch {
    // Missing or unreadable: the message below says where to put one.
  }
  throw new CliError(
    `No WebBoxes access token. Make one at ${TOKEN_URL} (write scope to send or take back, read is enough to watch),\n` +
      `then either set WEBBOXES_TOKEN or save it in the file ${file} (chmod 600 it).`,
  )
}

function readBase(io: CliIo): string {
  const text = (io.env.WEBBOXES_URL?.trim() || DEFAULT_BASE).replace(/\/+$/, '')
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new CliError('WEBBOXES_URL is not an address (for example https://webboxes.ai)')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new CliError(
      'WEBBOXES_URL must be https (http is accepted only for this computer), so the token is never sent in the clear',
    )
  }
  return text
}

/** The folder of DSH sessions, and where the root came from. */
function sessionsRoot(io: CliIo, given: string | undefined): string {
  if (given !== undefined) return given
  const dshHome = io.env.DSH_HOME?.trim()
  if (dshHome) return join(dshHome, 'sessions')
  return join(acrylRoot(io.platform, io.env, personHome(io.env, io.platform)), '.dsh', 'sessions')
}

interface Handle {
  read(): Promise<{
    readonly events: ReadonlyArray<{
      readonly type: string
      readonly seq: number
      readonly data: Readonly<Record<string, unknown>>
      readonly surfaceOp?: unknown
    }>
  }>
  append(events: never): Promise<void>
  flush(): Promise<void>
  close(): Promise<void>
}
interface Listed {
  readonly header: { readonly id: string; readonly cwd?: string }
  readonly sizeBytes?: number
}
interface Persistence extends OwnerLike, PersistenceLike {
  list(): Promise<readonly Listed[]>
  stat(id: never): Promise<Listed | undefined>
  open(id: never, access: 'read' | 'write'): Promise<Handle>
}

/** DSH's own persistence over the sessions folder, closed when `use` ends. */
async function withPersistence<T>(
  root: string,
  use: (persistence: Persistence) => Promise<T>,
): Promise<T> {
  try {
    if (!statSync(root).isDirectory()) throw new Error('not a folder')
  } catch {
    throw new CliError(
      `There is no sessions folder at ${root}. Give the right one with --sessions <folder>.`,
    )
  }
  const ctx = new Context()
  await ctx.plugin(JsonlSessionPersistence, { root, compression: 'zstd' })
  try {
    return await use((ctx as unknown as { sessionPersistence: Persistence }).sessionPersistence)
  } finally {
    await ctx.fiber.dispose()
  }
}

function threadOf(id: string | undefined): string {
  if (id === undefined)
    throw new CliError('Say which session: acryl cloud list shows their ids.', 2)
  if (!THREAD.test(id)) {
    throw new CliError(
      'This session id cannot be a box thread name (letters, digits, - and _, at most 80), so it cannot be moved.',
    )
  }
  return id
}

const kb = (bytes: number | undefined): string =>
  bytes === undefined
    ? '-'
    : bytes < 1024
      ? `${bytes} B`
      : bytes < 1024 * 1024
        ? `${(bytes / 1024).toFixed(1)} KB`
        : `${(bytes / 1024 / 1024).toFixed(1)} MB`

/** Reasons as counts, in the package's fixed wording: never anything from the conversation. */
function countReasons(reasons: readonly string[]): string {
  const counts = new Map<string, number>()
  for (const reason of reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1)
  return [...counts]
    .map(([reason, n]) => `${n} x ${reason.length > 110 ? `${reason.slice(0, 107)}...` : reason}`)
    .join('; ')
}

async function list(io: CliIo, sessions: string | undefined): Promise<number> {
  const root = sessionsRoot(io, sessions)
  io.out(`sessions: ${root}`)
  return withPersistence(root, async (persistence) => {
    const snapshots = await persistence.list()
    if (snapshots.length === 0) io.out('no sessions')
    for (const snapshot of snapshots) {
      const id = snapshot.header.id
      let title = ''
      let verdict: string
      try {
        const reader = await persistence.open(id as never, 'read')
        const { events } = await reader.read().finally(() => reader.close())
        for (const event of events) {
          if (event.type === 'session/title' && typeof event.data.title === 'string')
            title = event.data.title
        }
        const plan = planMove({
          events: events.map((event) => ({
            seq: event.seq,
            type: event.type,
            data: event.data,
            ...(event.surfaceOp === undefined ? {} : { surfaceOp: event.surfaceOp }),
          })),
        })
        const reasons = plan.ok ? [] : plan.refusals.map((refusal) => refusal.reason)
        if (!THREAD.test(id)) reasons.push('the session id cannot be a box thread name')
        verdict = reasons.length === 0 ? 'can move' : `cannot move: ${countReasons(reasons)}`
      } catch (error) {
        verdict = `cannot move: could not be read (${error instanceof Error ? error.name : 'error'})`
      }
      io.out(
        `${id}  ${kb(snapshot.sizeBytes)}  ${title === '' ? '(no title)' : JSON.stringify(title)}  ${verdict}`,
      )
    }
    return 0
  })
}

async function confirm(
  io: CliIo,
  findings: ReadonlyArray<{ what: string; where: string }>,
  yes: boolean,
): Promise<boolean> {
  io.out(
    `Found ${findings.length} thing${findings.length === 1 ? '' : 's'} that look${findings.length === 1 ? 's' : ''} like keys. They are removed from the copy that is sent (your local session keeps them):`,
  )
  for (const finding of findings) io.out(`  - ${finding.what} in ${finding.where}`)
  if (yes) return true
  if (!io.tty) {
    io.err('Nothing was sent. Run again with --yes-remove-keys to send the copy without them.')
    return false
  }
  return (await io.ask('Send the copy without them? [y/N] ')).trim().toLowerCase().startsWith('y')
}

async function send(
  io: CliIo,
  id: string | undefined,
  values: Values,
  target: (thread: string) => SendTarget,
  base: string,
): Promise<number> {
  const thread = threadOf(id)
  const boxId = need(values.box, '--box <box-id>')
  const chosen = modelOf(values.model ?? DEFAULT_BOX_MODEL, '--model')
  const model = { provider: chosen.provider, modelId: chosen.model }
  const root = sessionsRoot(io, values.sessions)
  io.out(`sessions: ${root}`)
  const work = mkdtempSync(join(tmpdir(), 'acryl-cloud-'))
  try {
    return await withPersistence(root, async (persistence) => {
      const prepared = await prepareMoveToBox(persistence, id as string, {
        workDir: join(work, 'session'),
        model,
      })
      if (!prepared.ok) {
        if (prepared.reason === 'in-use') io.err(prepared.message)
        else
          io.err(
            `This session cannot move yet: ${countReasons(prepared.refusals.map((refusal) => refusal.reason))}`,
          )
        return 1
      }
      const confirmed =
        prepared.findings.length === 0 ||
        (await confirm(io, prepared.findings, values['yes-remove-keys'] === true))
      if (!confirmed) return 1
      const sent = await sendSessionToBox(prepared, target(thread), {
        keyRemovalConfirmed: prepared.findings.length > 0,
      })
      if (!sent.ok) {
        io.err(
          sent.reason === 'box-refused'
            ? `The box refused it (${sent.status}): ${sent.message}`
            : 'message' in sent
              ? sent.message
              : 'Nothing was sent.',
        )
        return 1
      }
      const { imported, notRepeated, resumed } = sent.answer
      io.out(
        `Moved session ${thread} to box ${boxId}: ${kb(prepared.bytes)}, imported ${imported ? 'yes' : 'no'}, resumed ${resumed ? 'yes' : 'no'}, tool calls not repeated ${notRepeated}.`,
      )
      const code = await sendProject(io, persistence, thread, values.project, work, target(thread))
      io.out(`Open it: ${base}/dashboard/webboxes (box ${boxId})`)
      if (prepared.continueText !== undefined) {
        io.out(
          `The session stopped mid-work. To go on there (change the text if you like):\n  acryl cloud message ${thread} "${CONTINUE_TEXT}" --box ${boxId}`,
        )
      }
      return code
    })
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/** The project folder with the session: the one given, else the folder the session started in when it is still there. */
async function sendProject(
  io: CliIo,
  persistence: Persistence,
  thread: string,
  given: string | undefined,
  work: string,
  target: SendTarget,
): Promise<number> {
  let project = given
  if (project === undefined) {
    const cwd = (await persistence.stat(thread as never))?.header.cwd
    try {
      if (cwd !== undefined && statSync(cwd).isDirectory()) project = cwd
    } catch {
      // The folder is gone: only the session moves.
    }
  }
  if (project === undefined) {
    io.out(
      'No project folder was sent (the session has none that exists; --project <folder> sends one).',
    )
    return 0
  }
  try {
    const bundle = await bundleWorkspace(project, { thread, file: join(work, 'workspace.bundle') })
    const result = await sendWorkspaceToBox(bundle, target)
    if (!result.ok) {
      io.err(`The session moved, but the project folder did not: ${result.message}`)
      return 1
    }
    io.out(
      `Sent the project folder ${project}: commit ${result.commit.slice(0, 12)} on ${result.branch}.`,
    )
    return 0
  } catch (error) {
    if (!(error instanceof WorkspaceError)) throw error
    // A folder found on its own that is not a repository is a note; one the person named is a failure.
    const message = `The session moved, but the project folder ${project} was not sent: ${error.message}.`
    if (given === undefined) io.out(message)
    else io.err(message)
    return given === undefined ? 0 : 1
  }
}

const one = (line: string): string => line.replace(/\s+/g, ' ')
const shown = (event: BoxEvent): string => {
  const text = one(typeof event.data === 'string' ? event.data : JSON.stringify(event.data))
  return `${event.event}${event.id === undefined ? '' : ` #${event.id}`} ${text.length > 400 ? `${text.slice(0, 400)}... (${text.length - 400} more characters)` : text}`
}

async function watch(
  io: CliIo,
  id: string | undefined,
  values: Values,
  target: (thread: string) => SendTarget,
): Promise<number> {
  const thread = threadOf(id)
  need(values.box, '--box <box-id>')
  const stop = new AbortController()
  const onInterrupt = (): void => stop.abort()
  io.signal?.addEventListener('abort', onInterrupt, { once: true })
  process.once('SIGINT', onInterrupt)
  io.out(`Watching ${thread} in the box. Ctrl+C stops watching; the box keeps running.`)
  try {
    const ended = await watchBox(target(thread), {
      onEvent: (event) => io.out(shown(event)),
      signal: stop.signal,
    })
    if (ended.reason === 'refused') {
      io.err(`The box refused the watch (${ended.status}): ${ended.message}`)
      return 1
    }
    io.out('Stopped watching.')
    return 0
  } finally {
    process.removeListener('SIGINT', onInterrupt)
  }
}

async function message(
  io: CliIo,
  id: string | undefined,
  text: string | undefined,
  values: Values,
  target: (thread: string) => SendTarget,
): Promise<number> {
  const thread = threadOf(id)
  const boxId = need(values.box, '--box <box-id>')
  if (text === undefined || text.trim() === '')
    throw new CliError('Say the message, in quotes. Try: acryl cloud message --help', 2)
  const messageId = values['message-id'] ?? randomUUID()
  const sent = await messageInBox(target(thread), { messageId, content: text })
  if (!sent.ok) {
    io.err(
      sent.status === undefined
        ? `No answer from the server: ${sent.message}`
        : `The box refused it (${sent.status}): ${sent.message}`,
    )
    if (sent.uncertain)
      io.err(
        `It may have arrived. Send the same text again with --message-id ${messageId}: it cannot run twice.`,
      )
    return 1
  }
  if (sent.status === 'unanswered') {
    io.err(`The box took the message but gave no answer to it${sent.reason === undefined ? '' : `: ${sent.reason}`}.`)
    return 1
  }
  io.out(
    sent.status === 'done'
      ? `The box already ran this message. Bring the session home: acryl cloud back ${thread} --box ${boxId}`
      : `The box has the message (${sent.status}). Follow it: acryl cloud watch ${thread} --box ${boxId}`,
  )
  return 0
}

async function resume(
  io: CliIo,
  id: string | undefined,
  values: Values,
  target: (thread: string) => SendTarget,
): Promise<number> {
  const thread = threadOf(id)
  need(values.box, '--box <box-id>')
  const resumed = await resumeInBox(target(thread))
  if (!resumed.ok) {
    io.err(`The box refused it (${resumed.status}): ${resumed.message}`)
    return 1
  }
  io.out(`Resumed ${thread} in the box: ${one(JSON.stringify(resumed.status))}`)
  return 0
}

async function back(
  io: CliIo,
  id: string | undefined,
  values: Values,
  target: (thread: string) => SendTarget,
): Promise<number> {
  const thread = threadOf(id)
  need(values.box, '--box <box-id>')
  const model = modelOf(values.model ?? DEFAULT_BACK_MODEL, '--model')
  const root = sessionsRoot(io, values.sessions)
  io.out(`sessions: ${root}`)
  // The box's copy is the session once the box lets go, so it is kept where the person can find it, one folder for each time.
  const saved = join(
    acrylRoot(io.platform, io.env, personHome(io.env, io.platform)),
    'session-move',
    thread,
    new Date().toISOString().replace(/[:.]/g, '-'),
  )
  return withPersistence(root, async (persistence) => {
    const result = await takeBackFromBox(target(thread), persistence, thread, {
      model,
      workDir: saved,
    })
    if (result.ok) {
      io.out(
        `Took ${thread} back: ${result.newTurns} new turn${result.newTurns === 1 ? '' : 's'} from the box added here (${result.appended} log lines).`,
      )
      io.out(`The box's copy is saved at ${result.file}`)
      return 0
    }
    if (result.reason === 'box-refused') {
      io.err(`The box refused it (${result.status}): ${result.message}`)
      // the box keeps the session and nothing changed here: it can simply be asked again once the turn ends
      if (result.code === 'turn_running')
        io.err(`Follow the turn with: acryl cloud watch ${thread} --box ${values.box}, then run back again.`)
    }
    else io.err(result.message)
    if ('file' in result) io.err(`The box's copy is saved at ${result.file}`)
    return 1
  })
}

function need(value: string | undefined, name: string): string {
  if (value === undefined) throw new CliError(`${name} is needed. Try: acryl cloud --help`, 2)
  return value
}

type Values = {
  box?: string | undefined
  project?: string | undefined
  model?: string | undefined
  sessions?: string | undefined
  'yes-remove-keys'?: boolean | undefined
  'message-id'?: string | undefined
  agent?: string | undefined
  share?: string | undefined
  'share-results'?: boolean | undefined
  help?: boolean | undefined
}

/** Runs one command line; the result is the process's exit code (0 done, 1 not done, 2 the words were not understood). */
export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  const secrets: string[] = []
  const say = (to: (line: string) => void) => (line: string) => to(redactor(secrets)(line))
  const out = say(io.out)
  const err = say(io.err)
  const surroundings: CliIo = { ...io, out, err }
  try {
    const [command, ...rest] = argv
    if (command === undefined || command === '--help' || command === '-h' || command === 'help') {
      out(HELP.trimEnd())
      return command === undefined ? 2 : 0
    }
    if (!(command in COMMAND_HELP))
      throw new CliError(`Unknown command "${command}". Try: acryl cloud --help`, 2)
    let parsed: ReturnType<typeof parseArgs>
    try {
      parsed = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          box: { type: 'string' },
          project: { type: 'string' },
          model: { type: 'string' },
          sessions: { type: 'string' },
          'yes-remove-keys': { type: 'boolean' },
          'message-id': { type: 'string' },
          agent: { type: 'string' },
          share: { type: 'string' },
          'share-results': { type: 'boolean' },
          help: { type: 'boolean', short: 'h' },
        },
      })
    } catch (error) {
      throw new CliError(
        `${error instanceof Error ? error.message : String(error)}. Try: acryl cloud ${command} --help`,
        2,
      )
    }
    const values = parsed.values as Values
    if (values.help === true) {
      out(COMMAND_HELP[command]?.trimEnd() ?? '')
      return 0
    }
    const words = command === 'message' ? 2 : command === 'attach' ? Number.POSITIVE_INFINITY : 1
    if (parsed.positionals.length > words)
      throw new CliError(
        `Too many words: ${parsed.positionals.slice(words).join(' ')}. Try: acryl cloud ${command} --help`,
        2,
      )
    const [id, text] = parsed.positionals
    if (command === 'list') return await list(surroundings, values.sessions)
    const token = readToken(surroundings)
    secrets.push(token)
    const base = readBase(surroundings)
    if (command === 'attach') {
      const box = need(values.box, '--box <box-id>')
      if (values.share !== undefined && values.share !== 'session') throw new CliError('--share takes one value: session. Try: acryl attach --help', 2)
      if (values['share-results'] === true && values.share === undefined) throw new CliError('--share-results needs --share session. Try: acryl attach --help', 2)
      return await attach({ base, token, box, agent: values.agent ?? 'claude', args: parsed.positionals, fetch: io.fetch, out, env: io.env, share: values.share === 'session', shareResults: values['share-results'] === true })
    }
    const target = (thread: string): SendTarget => ({
      base,
      boxId: need(values.box, '--box <box-id>'),
      thread,
      headers: { authorization: `Bearer ${token}` },
      fetch: io.fetch,
    })
    if (command === 'send') return await send(surroundings, id, values, target, base)
    if (command === 'message') return await message(surroundings, id, text, values, target)
    if (command === 'watch') return await watch(surroundings, id, values, target)
    if (command === 'resume') return await resume(surroundings, id, values, target)
    return await back(surroundings, id, values, target)
  } catch (error) {
    if (error instanceof CliError) {
      err(error.message)
      return error.code
    }
    err(`Failed: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}

/** The surroundings of a real run. */
export function processIo(): CliIo {
  const tty = Boolean(process.stdin.isTTY && process.stdout.isTTY)
  return {
    env: process.env,
    platform: process.platform,
    out: (line) => console.log(line),
    err: (line) => console.error(line),
    tty,
    ask: async (question) => {
      const prompt = createInterface({ input: process.stdin, output: process.stderr })
      try {
        return await prompt.question(question)
      } finally {
        prompt.close()
      }
    },
    fetch: (url, init) => fetch(url, init),
  }
}
