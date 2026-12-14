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
 */

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'

/** A heartbeat is well inside the box's 40 s away window, so one lost ask never drops the row. */
export const HEARTBEAT_MS = 15_000

export type AttachStatus = 'working' | 'waiting' | 'idle' | 'attached'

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
  const report = (state: string) =>
    `curl -fsS -m 2 -X POST "$ACRYL_ATTACH_URL" -H "authorization: Bearer $ACRYL_ATTACH_SECRET" -d '${state}' >/dev/null 2>&1 || true`
  const hook = (state: string, matcher?: string) => [{ ...(matcher === undefined ? {} : { matcher }), hooks: [{ type: 'command', command: report(state) }] }]
  return JSON.stringify({ hooks: { UserPromptSubmit: hook('working'), PostToolUse: hook('working', '*'), Notification: hook('waiting'), Stop: hook('idle') } })
}

const STATES = new Set<AttachStatus>(['working', 'waiting', 'idle'])

/** A listener on this computer's loopback that takes the agent's hook reports, guarded by a random secret. */
export async function statusListener(onStatus: (status: AttachStatus) => void): Promise<{ readonly url: string; readonly secret: string; readonly server: Server }> {
  const secret = randomBytes(24).toString('hex')
  const server = createServer((request, response) => {
    let body = ''
    request.setEncoding('utf8')
    request.on('data', (chunk: string) => { if (body.length < 64) body += chunk })
    request.on('end', () => {
      const ok = request.method === 'POST' && request.headers.authorization === `Bearer ${secret}` && STATES.has(body.trim() as AttachStatus)
      if (ok) onStatus(body.trim() as AttachStatus)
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
  let status: AttachStatus = 'attached'
  let failures = 0

  const ask = async (extra: Record<string, string>): Promise<void> => {
    const query = new URLSearchParams({ tab, agent: name, status, ...extra })
    try {
      const response = await options.fetch(`${presenceUrl(options.base, options.box)}?${query.toString()}`, { headers: { authorization: `Bearer ${options.token}` } })
      if (response.ok) {
        if (failures > 0) options.out(`attach: the box sees ${name} again`)
        failures = 0
        return
      }
      failures += 1
      if (failures === 1) options.out(`attach: the box did not take the heartbeat (HTTP ${String(response.status)}); ${name} keeps running, retrying`)
    } catch {
      failures += 1
      if (failures === 1) options.out(`attach: the box cannot be reached; ${name} keeps running, retrying`)
    }
  }

  const listener = known?.hooks === true ? await statusListener((next) => { if (next !== status) { status = next; void ask({}) } }) : undefined
  await ask({})
  options.out(`attach: ${name} is attached to box ${options.box}. The team sees that it is attached and what it is doing, never its conversation.`)
  const timer = setInterval(() => { void ask({}) }, HEARTBEAT_MS)
  try {
    const args = listener === undefined ? options.args : ['--settings', claudeHookSettings(), ...options.args]
    const env = listener === undefined ? { ...options.env } : { ...options.env, ACRYL_ATTACH_URL: listener.url, ACRYL_ATTACH_SECRET: listener.secret }
    return await (options.run ?? runInTerminal)(command, args, env)
  } finally {
    clearInterval(timer)
    listener?.server.close()
    await ask({ leave: '1' })
    options.out(`attach: ${name} is detached from box ${options.box}`)
  }
}
