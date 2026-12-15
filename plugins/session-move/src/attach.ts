/**
 * `acryl attach`: run your own coding agent on this computer and show the box's team that it is attached (WebBoxes spec 039 FR-014/015, level 1).
 *
 * The agent stays yours: your login, your subscription, this terminal. The box learns only that it is attached, its name and what it is doing
 * (working, waiting for you, idle); never its conversation. The heartbeat is the box frame's presence ask (`/api/acryl-blends-frame/presence` with
 * `agent=` and `status=`) sent every {@link HEARTBEAT_MS} through WebBoxes with your token; the box drops the row when the heartbeats stop, and at once
 * on `leave=1` when the agent exits or you press Ctrl+C.
 *
 * Status comes from the agent itself, not from its screen: Claude Code runs a hook on "prompt submitted", "tool finished", "needs you" and "turn
 * finished" (the same contract as ACRYL's own terminals, `@acryldev/workspace` agents/status/claude-hooks.ts), and the hook posts to a listener on
 * this computer's loopback that only holds a random secret. Other agents show as "attached".
 *
 * Level 2 (spec 039 step 6, `--share session`): the same hooks also hand over what happened (the prompt, one line per tool call, the agent's answer
 * at the end of a turn; tool output only with `--share-results`), and the beat becomes a `POST` carrying those turns, at most one every
 * {@link SHARE_MIN_MS}. The box keeps them in memory for the person and people with Prompt access, and drops them when the agent leaves.
 */

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'

/** The sentence a refusal carries (`{ message }`), or undefined when it carries none. */
async function refusalOf(response: Response): Promise<string | undefined> {
  const body = (await response.json().catch(() => undefined)) as { message?: unknown } | undefined
  return typeof body?.message === 'string' && body.message.trim() !== '' ? body.message.trim() : undefined
}

/** A heartbeat is well inside the box's 40 s away window, so one lost ask never drops the row. */
export const HEARTBEAT_MS = 15_000

export type AttachStatus = 'working' | 'waiting' | 'idle' | 'attached'

/** At level 2, turns go to the box at most this often (the web app's contract: one call with events every 5 s). */
export const SHARE_MIN_MS = 5_000
const EVENTS_PER_CALL = 50
const TEXT_MAX = 4000

/** One turn as the box keeps it (contract: webboxesai specs/039 step6-attach-level2.md). */
export interface ShareEvent {
  readonly n: number
  readonly at: number
  readonly kind: 'user' | 'assistant' | 'tool' | 'result' | 'note'
  readonly text: string
  readonly tool?: string
  readonly ok?: boolean
}
type Turn = Omit<ShareEvent, 'n' | 'at'>

const cut = (text: string): string => (text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 3)}...` : text)

/** A tool call in one line: its name and what it worked on. */
function toolLine(name: string, input: Record<string, unknown> | undefined): string {
  const on = [input?.['command'], input?.['file_path'], input?.['path'], input?.['pattern'], input?.['url'], input?.['description']].find((v): v is string => typeof v === 'string')
  return cut(on === undefined ? name : `${name}: ${on.split('\n', 1)[0] ?? ''}`)
}

/** The text of the last assistant message in a Claude Code transcript (JSON lines). */
export async function lastAnswer(transcript: string): Promise<string | undefined> {
  const lines = (await readFile(transcript, 'utf8').catch(() => '')).trim().split('\n').reverse()
  for (const line of lines) {
    try {
      const entry = JSON.parse(line) as { type?: string; message?: { content?: unknown } }
      if (entry.type !== 'assistant' || !Array.isArray(entry.message?.content)) continue
      const text = (entry.message.content as { type?: string; text?: string }[]).filter(part => part.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n').trim()
      if (text !== '') return cut(text)
    } catch {
      // a line that is not JSON is skipped
    }
  }
  return undefined
}

/** What a Claude Code hook's input tells the team, as turns (empty for a hook that says nothing new). */
export async function turnsOf(hook: Record<string, unknown>, shareResults: boolean): Promise<Turn[]> {
  switch (hook['hook_event_name']) {
    case 'UserPromptSubmit':
      return typeof hook['prompt'] === 'string' ? [{ kind: 'user', text: cut(hook['prompt']) }] : []
    case 'PostToolUse': {
      const name = typeof hook['tool_name'] === 'string' ? hook['tool_name'].slice(0, 60) : 'tool'
      const turns: Turn[] = [{ kind: 'tool', tool: name, text: toolLine(name, hook['tool_input'] as Record<string, unknown> | undefined) }]
      const output = hook['tool_response']
      if (shareResults && output !== undefined) turns.push({ kind: 'result', tool: name, text: cut(typeof output === 'string' ? output : JSON.stringify(output)) })
      return turns
    }
    case 'Notification':
      return typeof hook['message'] === 'string' ? [{ kind: 'note', text: cut(hook['message']) }] : []
    case 'Stop': {
      const answer = typeof hook['transcript_path'] === 'string' ? await lastAnswer(hook['transcript_path']) : undefined
      return answer === undefined ? [] : [{ kind: 'assistant', text: answer }]
    }
    default:
      return []
  }
}

/** Agents the attach command knows by a short name: the command it runs and the name the team sees. */
export const KNOWN_AGENTS: Readonly<Record<string, { readonly command: string; readonly name: string; readonly hooks: boolean }>> = {
  claude: { command: 'claude', name: 'Claude Code', hooks: true },
  codex: { command: 'codex', name: 'Codex', hooks: false },
  pi: { command: 'pi', name: 'Pi', hooks: false },
}

/** Where a box's presence is asked through WebBoxes. */
export function presenceUrl(base: string, box: string): string {
  // shortcut: the gate's token path is being built (spec 039 step 5); this is the one place to change when its final address is known.
  return `${base}/api/webboxes/${encodeURIComponent(box)}/attach`
}

/** The Claude Code settings that make it report its state to `url` (with `secret` read from the environment, never written into the JSON). */
export function claudeHookSettings(): string {
  // The hook's own input (JSON on stdin) goes along: at level 2 it becomes the shared turns; at level 1 only the state is used.
  const report = (state: string) =>
    `curl -fsS -m 2 -X POST "$ACRYL_ATTACH_URL" -H "authorization: Bearer $ACRYL_ATTACH_SECRET" -H "x-acryl-state: ${state}" -H "content-type: application/json" --data-binary @- >/dev/null 2>&1 || true`
  const hook = (state: string, matcher?: string) => [{ ...(matcher === undefined ? {} : { matcher }), hooks: [{ type: 'command', command: report(state) }] }]
  return JSON.stringify({ hooks: { UserPromptSubmit: hook('working'), PostToolUse: hook('working', '*'), Notification: hook('waiting'), Stop: hook('idle') } })
}

const STATES = new Set<AttachStatus>(['working', 'waiting', 'idle'])

const HOOK_BODY_MAX = 1024 * 1024

/** A listener on this computer's loopback that takes the agent's hook reports, guarded by a random secret. `onHook` gets the hook's input. */
export async function statusListener(onStatus: (status: AttachStatus) => void, onHook: (hook: Record<string, unknown>) => void = () => {}): Promise<{ readonly url: string; readonly secret: string; readonly server: Server }> {
  const secret = randomBytes(24).toString('hex')
  const server = createServer((request, response) => {
    let body = ''
    request.setEncoding('utf8')
    request.on('data', (chunk: string) => { if (body.length < HOOK_BODY_MAX) body += chunk })
    request.on('end', () => {
      const state = String(request.headers['x-acryl-state'] ?? body).trim()
      const ok = request.method === 'POST' && request.headers.authorization === `Bearer ${secret}` && STATES.has(state as AttachStatus)
      if (ok) {
        onStatus(state as AttachStatus)
        try {
          const hook: unknown = JSON.parse(body)
          if (hook !== null && typeof hook === 'object') onHook(hook as Record<string, unknown>)
        } catch {
          // level 1 hooks send only the state
        }
      }
      response.writeHead(ok ? 204 : 403).end()
    })
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('the status listener has no port')
  return { url: `http://127.0.0.1:${String(address.port)}/`, secret, server }
}

export interface AttachOptions {
  readonly base: string
  readonly token: string
  readonly box: string
  /** A known short name (claude, codex, pi) or any command. */
  readonly agent: string
  /** Extra arguments for the agent. */
  readonly args: readonly string[]
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>
  readonly out: (line: string) => void
  readonly env: Readonly<Record<string, string | undefined>>
  /** Level 2: share the session's turns (`--share session`), and tool output too (`--share-results`). */
  readonly share?: boolean
  readonly shareResults?: boolean
  /** Runs the agent; a test passes its own. Resolves with its exit code. */
  readonly run?: (command: string, args: readonly string[], env: Record<string, string | undefined>) => Promise<number>
}

/** The agent owns the terminal: Ctrl+C goes to it (same process group), and this process stays to send the leave when it exits. */
const runInTerminal = (command: string, args: readonly string[], env: Record<string, string | undefined>) =>
  new Promise<number>((resolve, reject) => {
    const ignore = () => {}
    process.on('SIGINT', ignore)
    const child = spawn(command, [...args], { stdio: 'inherit', env })
    child.on('error', (error) => { process.off('SIGINT', ignore); reject(error) })
    child.on('exit', (code) => { process.off('SIGINT', ignore); resolve(code ?? 1) })
  })

/** Attach, run the agent until it exits, detach. Resolves with the agent's exit code. */
export async function attach(options: AttachOptions): Promise<number> {
  const known = KNOWN_AGENTS[options.agent]
  const command = known?.command ?? options.agent
  const name = known?.name ?? options.agent
  const tab = `attach-${randomBytes(12).toString('hex')}`
  const url = presenceUrl(options.base, options.box)
  const auth = { authorization: `Bearer ${options.token}` }
  let status: AttachStatus = 'attached'
  let failures = 0
  // Level 2 state: the turns not yet taken by the box, numbered from 1; `sharing` turns off when the box's frame is too old (404).
  let sharing = options.share === true && known?.hooks === true
  const pending: ShareEvent[] = []
  let next = 1
  let lastSent = 0
  let sending: Promise<void> | undefined
  let later: ReturnType<typeof setTimeout> | undefined

  const answered = async (response: Response): Promise<boolean> => {
    if (response.ok) {
      if (failures > 0) options.out(`attach: the box sees ${name} again`)
      failures = 0
      return true
    }
    failures += 1
    if (failures !== 1) return false
    // A refusal says why in a sentence (webboxes.ai: not your box, or the box requires the session shown: attach with --share session).
    const reason = response.status === 403 ? await refusalOf(response) : undefined
    options.out(reason === undefined
      ? `attach: the box did not take the heartbeat (HTTP ${String(response.status)}); ${name} keeps running, retrying`
      : `attach: the box refused ${name}: ${reason}`)
    return false
  }
  const unreachable = () => {
    failures += 1
    if (failures === 1) options.out(`attach: the box cannot be reached; ${name} keeps running, retrying`)
  }

  // Level 1: the presence ask as a GET.
  const ask = async (extra: Record<string, string>): Promise<void> => {
    const query = new URLSearchParams({ tab, agent: name, status, ...extra })
    try {
      await answered(await options.fetch(`${url}?${query.toString()}`, { headers: auth }))
    } catch {
      unreachable()
    }
  }

  // Level 2: the beat as a POST with the turns the box has not taken; it answers the highest n it holds.
  const post = async (leave: boolean): Promise<void> => {
    const events = pending.slice(0, EVENTS_PER_CALL)
    lastSent = Date.now()
    try {
      const response = await options.fetch(url, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ tab, agent: name, status, visibility: 2, leave, events }) })
      if (response.status === 404) {
        sharing = false
        pending.length = 0
        options.out(`attach: this box is too old to show a session; it shows only that ${name} is attached`)
        return
      }
      if (!(await answered(response))) return
      const { last } = (await response.json().catch(() => ({}))) as { last?: unknown }
      if (typeof last === 'number') while (pending.length > 0 && pending[0]!.n <= last) pending.shift()
    } catch {
      unreachable()
    }
  }

  // One beat at a time; turns wait until SHARE_MIN_MS after the last call.
  const beat = (): void => {
    if (!sharing) {
      void ask({})
      return
    }
    if (sending !== undefined || later !== undefined) return
    const wait = lastSent + SHARE_MIN_MS - Date.now()
    if (wait > 0) {
      later = setTimeout(() => { later = undefined; beat() }, wait)
      return
    }
    sending = post(false).finally(() => {
      sending = undefined
      if (pending.length > 0) beat()
    })
  }

  const onHook = (hook: Record<string, unknown>): void => {
    if (!sharing) return
    void turnsOf(hook, options.shareResults === true).then((turns) => {
      for (const turn of turns) pending.push({ n: next++, at: Date.now(), ...turn })
      if (turns.length > 0) beat()
    })
  }

  const listener = known?.hooks === true ? await statusListener((state) => { if (state !== status) { status = state; beat() } }, onHook) : undefined
  if (sharing) await post(false)
  else await ask({})
  options.out(
    sharing
      ? `attach: ${name} is attached to box ${options.box} and shares its session: people in the box with Prompt access or more see what you ask, what it answers and one line per tool call${options.shareResults === true ? ', and tool output' : ''}. Secrets in known shapes are hidden; anything else you paste is shared. Nothing is kept after it leaves.`
      : `attach: ${name} is attached to box ${options.box}. The team sees that it is attached and what it is doing, never its conversation.`,
  )
  const timer = setInterval(beat, HEARTBEAT_MS)
  try {
    const args = listener === undefined ? options.args : ['--settings', claudeHookSettings(), ...options.args]
    const env = listener === undefined ? { ...options.env } : { ...options.env, ACRYL_ATTACH_URL: listener.url, ACRYL_ATTACH_SECRET: listener.secret }
    return await (options.run ?? runInTerminal)(command, args, env)
  } finally {
    clearInterval(timer)
    if (later !== undefined) clearTimeout(later)
    await sending
    listener?.server.close()
    // The turns of the last few seconds go before the leave, so the end of the session is seen while the agent is still listed.
    if (sharing && pending.length > 0) await post(false)
    await ask({ leave: '1' })
    options.out(`attach: ${name} is detached from box ${options.box}`)
  }
}
