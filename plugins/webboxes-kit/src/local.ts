import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exchange } from './http.ts'
import { addHandler, AGENT_PATH, createReceiver, EVENTS_PATH, OPERATIONS_PREFIX } from './serve.ts'
import { type AskOptions, type CallOptions, type CloudEvent, type Kit, KitError } from './types.ts'

export type LocalOptions = {
  /** This box's name, as the other local boxes call it: lowercase letters, digits and hyphens. */
  name: string
  /** Where this box's HTTP server listens, so the other local boxes can reach it. */
  url: string
  /** The folder where the local boxes find each other. The same folder for every box on this machine. */
  dir?: string | undefined
  /** Stands in for the box's agent on a laptop: what to answer when another box asks. Without it, asking this box is refused. */
  agent?: ((message: string, from: string | undefined) => string | Promise<string>) | undefined
}

type Entry = { name: string; url: string; operations: string[]; events: string[]; agent: boolean }

const NAME = /^[a-z0-9][a-z0-9-]*$/
export const defaultLocalDir = () => join(tmpdir(), 'webboxes-local')

/**
 * The local provider (FR-014, FR-033): "the one local user may do everything". Boxes find each other through one folder, one small JSON file per
 * running box (its name, address, operations and events), and talk straight to each other's HTTP server on the same routes the platform uses.
 * Nothing is signed or ruled: this is for a laptop, on the loopback.
 */
export function localKit(options: LocalOptions): Kit {
  if (!NAME.test(options.name)) throw new KitError('bad_input', `A local box name is lowercase letters, digits and hyphens, not "${options.name}".`)

  const dir = options.dir ?? defaultLocalDir()
  const url = options.url.replace(/\/+$/, '')
  const receiver = createReceiver({ verify: null, agent: options.agent })
  const file = (name: string) => join(dir, `${name}.json`)

  function publish() {
    const entry: Entry = { name: options.name, url, operations: [...receiver.operations.keys()], events: [...receiver.events.keys()], agent: Boolean(options.agent) }
    mkdirSync(dir, { recursive: true })
    // written whole then renamed, so another box never reads half a file
    writeFileSync(`${file(options.name)}.tmp`, JSON.stringify(entry))
    renameSync(`${file(options.name)}.tmp`, file(options.name))
  }
  publish()

  function find(box: string): Entry {
    try {
      if (NAME.test(box)) return JSON.parse(readFileSync(file(box), 'utf8')) as Entry
    } catch {
      // not there: said below
    }
    throw new KitError('not_found', `No box named ${box} is running on this machine. Start it with the same folder (${dir}).`)
  }

  const headers = (extra: Record<string, string> = {}) => ({
    'content-type': 'application/json',
    'webboxes-org': 'local',
    'webboxes-person': 'local',
    'webboxes-caller-box': options.name,
    ...extra,
  })

  async function post(entry: Entry, path: string, body: unknown, callOptions: CallOptions | undefined, what: string) {
    const answer = await exchange(fetch, `${entry.url}${path}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) }, callOptions, what)
    let parsed: unknown
    try {
      parsed = JSON.parse(answer.text)
    } catch {
      parsed = undefined
    }
    if (answer.status < 200 || answer.status >= 300) {
      const said = typeof parsed === 'object' && parsed !== null && 'error' in parsed ? String((parsed as { error: unknown }).error) : `${what} answered ${answer.status}.`
      throw new KitError(answer.status === 404 ? 'not_found' : 'failed', said)
    }
    return parsed
  }

  return {
    provider: 'local',
    boxes: {
      call: async <Output = unknown>(box: string, operation: string, input: unknown = {}, callOptions?: CallOptions) => {
        const entry = find(box)
        if (!entry.operations.includes(operation)) throw new KitError('not_found', `Box ${box} does not offer ${operation}.`)
        return (await post(entry, `${OPERATIONS_PREFIX}${encodeURIComponent(operation)}`, input, callOptions, `${operation} of ${box}`)) as Output
      },
      offer: (operation, handler) => {
        receiver.operations.set(operation, handler)
        publish()
        return () => {
          if (receiver.operations.get(operation) === handler) receiver.operations.delete(operation)
          publish()
        }
      },
    },
    events: {
      publish: async (type, data = {}, callOptions) => {
        const event: CloudEvent = { id: `evt_${crypto.randomUUID()}`, type, source: options.name, time: new Date().toISOString(), data }
        const listeners = readdirSync(dir)
          .filter((f) => f.endsWith('.json'))
          .flatMap((f) => {
            try {
              const entry = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Entry
              return entry.name !== options.name && entry.events.includes(type) ? [entry] : []
            } catch {
              return []
            }
          })
        // best effort, like a delivery whose retries ran out: a box that is gone does not stop the others
        await Promise.allSettled(listeners.map((entry) => post(entry, EVENTS_PATH, event, callOptions, `delivering ${type} to ${entry.name}`)))
        return { attempted: listeners.length }
      },
      on: (type, handler) => {
        const stop = addHandler(receiver.events, type, handler)
        publish()
        return () => (stop(), publish())
      },
    },
    agents: {
      ask: async (box: string, message: string, askOptions?: AskOptions) => {
        const entry = find(box)
        if (!entry.agent) throw new KitError('refused', `Box ${box} has no agent on this machine. Start it with a local agent.`)
        const answer = (await post(entry, AGENT_PATH, { message, from: options.name }, askOptions, `the agent of ${box}`)) as { text?: string }
        return { taskId: `local_${crypto.randomUUID()}`, state: 'completed', text: String(answer?.text ?? ''), contextId: askOptions?.contextId }
      },
    },
    permissions: { may: async () => true },
    handle: receiver.handle,
    close: async () => rmSync(file(options.name), { force: true }),
  }
}
