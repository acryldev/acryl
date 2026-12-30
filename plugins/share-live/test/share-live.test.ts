import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { ApprovalPoll, TunnelOptions } from '@acryldev/share'
import { Context } from '@deepseek-ai/cordis'
import * as plugin from '../index.ts'
import {
  ShareLiveController,
  type ShareLiveDeps,
  type ShareLivePhase,
  type ShareLiveStatus,
  type ShareRoute,
  type ShareTransport,
} from '../index.ts'

const KEY = 'k'.repeat(43)

const until = async (check: () => boolean, what = 'condition') => {
  const end = Date.now() + 3000
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`)
    await new Promise((r) => setTimeout(r, 10))
  }
}

const untilPhase = async (
  controller: ShareLiveController,
  phase: ShareLivePhase,
): Promise<ShareLiveStatus> => {
  const end = Date.now() + 3000
  for (;;) {
    const status = await controller.status()
    if (status.phase === phase) return status
    if (Date.now() > end) throw new Error(`timed out waiting for ${phase}; got ${status.phase}`)
    await new Promise((r) => setTimeout(r, 10))
  }
}

function world(over: Partial<ShareLiveDeps> = {}) {
  const home = mkdtempSync(join(tmpdir(), 'share-live-'))
  const calls: string[] = []
  const shared = {
    start: [] as Array<{ readonly origin: string }>,
    stopped: 0,
    routes: [] as ShareRoute[],
    running: false,
  }
  let stopWait: Promise<void> | undefined
  let stopRelease: (() => void) | undefined
  const tunnels: Array<{ options: TunnelOptions; stopped: boolean }> = []
  let poll: ApprovalPoll = { status: 'pending' }
  let startedAnswer: Awaited<ReturnType<ShareTransport['startShare']>> = {
    status: 'approved',
    url: 'https://small-crm.webboxes.ai',
  }
  let available = true
  let stopFails = false
  const transport: ShareTransport = {
    requestApproval: async () => {
      calls.push('request')
      return {
        code: 'ABCD-EFGH',
        secret: 's'.repeat(43),
        approveUrl: 'https://webboxes.ai/share/allow?code=ABCD-EFGH',
        expiresIn: 600,
      }
    },
    pollApproval: async () => {
      calls.push('poll')
      return poll
    },
    startShare: async (key) => {
      calls.push(`start:${key}`)
      return startedAnswer
    },
    stopShare: async (key) => {
      calls.push(`stop:${key}`)
      if (stopFails) throw new Error('webboxes.ai answered 502')
      return { status: 'stopped' }
    },
    shareAvailable: async () => {
      calls.push('available')
      return available
    },
    startTunnel: (options) => {
      const tunnel = { options, stopped: false }
      tunnels.push(tunnel)
      return {
        stop: () => {
          tunnel.stopped = true
        },
      }
    },
  }
  const controller = new ShareLiveController({
    home,
    appName: 'Small CRM',
    sharedApp: {
      describe: () => shared.routes,
      start: async (options) => {
        shared.start.push(options)
        shared.running = true
        return 4567
      },
      stop: async () => {
        const wait = stopWait
        if (wait !== undefined) await wait
        shared.stopped += 1
        shared.running = false
      },
    },
    hasGate: () => false,
    transport,
    pollMs: 5,
    hostname: () => 'my-laptop',
    ...over,
  })
  const close = () => rmSync(home, { recursive: true, force: true })
  return {
    home,
    shared,
    tunnels,
    calls,
    controller,
    close,
    setPoll: (next: ApprovalPoll) => {
      poll = next
    },
    setStarted: (next: typeof startedAnswer) => {
      startedAnswer = next
    },
    setAvailable: (next: boolean) => {
      available = next
    },
    setStopFails: (next: boolean) => {
      stopFails = next
    },
    holdStop: () => {
      stopWait = new Promise<void>((resolve) => {
        stopRelease = resolve
      })
    },
    releaseStop: () => {
      stopRelease?.()
      stopRelease = undefined
      stopWait = undefined
    },
  }
}

/** Start from the preview, approve in the browser, and wait until the tunnel is up and online. */
async function goLive(w: ReturnType<typeof world>): Promise<void> {
  await w.controller.start()
  w.setPoll({ status: 'approved', key: KEY, url: 'https://small-crm.webboxes.ai' })
  const index = w.tunnels.length
  await until(() => w.tunnels.length > index)
  w.tunnels.at(-1)!.options.onState?.('online')
  await untilPhase(w.controller, 'live')
}

test('approval, the key file, the visitor listener and the tunnel; the key never appears in a status', async () => {
  const w = world()
  try {
    w.shared.routes = [
      { method: 'POST', path: '/api/chat', owner: 'routes', kind: 'app', risk: 'key' },
    ]
    assert.equal((await w.controller.status()).available, true)
    const described = await w.controller.describe()
    assert.equal(described.gate, false)
    assert.equal(described.routes[0]?.risk, 'key')
    const started = await w.controller.start()
    assert.equal(started.phase, 'approving')
    assert.equal(started.code, 'ABCD-EFGH')
    assert.equal(started.approveUrl, 'https://webboxes.ai/share/allow?code=ABCD-EFGH')
    assert.equal(JSON.stringify(started).includes('s'.repeat(43)), false)
    w.setPoll({ status: 'approved', key: KEY, url: 'https://small-crm.webboxes.ai' })
    await until(() => w.tunnels.length === 1)
    const starting = await w.controller.status()
    assert.equal(starting.phase, 'starting')
    assert.equal(starting.url, 'https://small-crm.webboxes.ai')
    assert.deepEqual(w.shared.start, [{ origin: 'https://small-crm.webboxes.ai' }])
    assert.equal(w.tunnels[0]?.options.port, 4567)
    assert.equal(w.tunnels[0]?.options.key, KEY)
    assert.equal(w.tunnels[0]?.options.hub, 'wss://hub.webboxes.ai')
    w.tunnels[0]?.options.onState?.('online')
    assert.equal((await w.controller.status()).phase, 'live')
    assert.equal(JSON.stringify(await w.controller.status()).includes(KEY), false)
    assert.equal(JSON.stringify(await w.controller.describe()).includes(KEY), false)
    const keyFile = join(w.home, 'share-live.json')
    assert.equal(existsSync(keyFile), true)
    if (process.platform !== 'win32') assert.equal(statSync(keyFile).mode & 0o777, 0o600)
    assert.deepEqual(JSON.parse(readFileSync(keyFile, 'utf8')), { key: KEY })
  } finally {
    await w.controller.dispose()
    w.close()
  }
})

test('Stop closes the tunnel, tells the web app and stops the listener; Start again uses the key and asks no approval', async () => {
  const w = world()
  try {
    await goLive(w)
    const stopped = await w.controller.stop()
    assert.equal(stopped.phase, 'stopped')
    assert.equal(stopped.url, 'https://small-crm.webboxes.ai')
    assert.equal(w.tunnels[0]?.stopped, true)
    assert.ok(w.calls.includes(`stop:${KEY}`))
    assert.equal(w.shared.stopped, 1)
    assert.equal(existsSync(join(w.home, 'share-live.json')), true)
    const requestsBefore = w.calls.filter((c) => c === 'request').length
    const again = await w.controller.start()
    assert.equal(again.phase, 'starting')
    assert.equal(w.calls.filter((c) => c === 'request').length, requestsBefore)
    assert.ok(w.calls.includes(`start:${KEY}`))
    assert.equal(w.tunnels.length, 2)
    assert.equal(w.shared.start.length, 2)
  } finally {
    await w.controller.dispose()
    w.close()
  }
})

test('offline keeps the address and reconnects; Tunnel ends map to plain phases; removed drops the key', async () => {
  const w = world()
  try {
    await goLive(w)
    w.tunnels[0]?.options.onState?.('offline')
    assert.equal((await w.controller.status()).phase, 'offline')
    w.tunnels[0]?.options.onState?.('online')
    assert.equal((await w.controller.status()).phase, 'live')
    const reasons = [
      ['stopped', 'stopped'],
      ['blocked', 'blocked'],
      ['over', 'limited'],
      ['apps', 'tooMany'],
      ['replaced', 'replaced'],
    ] as const
    for (const [index, [reason, phase]] of reasons.entries()) {
      if (index > 0) {
        const previous = w.tunnels.length
        await w.controller.start()
        await until(() => w.tunnels.length > previous)
      }
      w.tunnels.at(-1)!.options.onEnd?.(reason)
      assert.equal((await w.controller.status()).phase, phase, reason)
      assert.equal(existsSync(join(w.home, 'share-live.json')), true, reason)
    }
    const w2 = world()
    try {
      await goLive(w2)
      w2.tunnels[0]?.options.onEnd?.('removed')
      assert.equal((await w2.controller.status()).phase, 'removed')
      assert.equal(existsSync(join(w2.home, 'share-live.json')), false)
    } finally {
      await w2.controller.dispose()
      w2.close()
    }
  } finally {
    await w.controller.dispose()
    w.close()
  }
})

test('app close (dispose) stops the tunnel and the listener and keeps the key; a gate refuses before any share', async () => {
  const w = world()
  try {
    await goLive(w)
    await w.controller.dispose()
    assert.equal(w.tunnels[0]?.stopped, true)
    assert.equal(w.shared.stopped, 1)
    assert.equal(existsSync(join(w.home, 'share-live.json')), true)
    assert.equal(
      w.calls.some((c) => c.startsWith('stop:')),
      false,
    )
  } finally {
    w.close()
  }
  const g = world({ hasGate: () => true })
  try {
    assert.equal((await g.controller.status()).gate, true)
    assert.equal((await g.controller.start()).phase, 'off')
    assert.equal(
      g.calls.some((c) => c === 'request'),
      false,
    )
    assert.equal(g.shared.start.length, 0)
  } finally {
    await g.controller.dispose()
    g.close()
  }
})

test('a removed key, a cancelled or expired approval, and a stopped API', async () => {
  const w = world()
  try {
    await goLive(w)
    await w.controller.stop()
    w.setStarted({ status: 'removed' })
    assert.equal((await w.controller.start()).phase, 'removed')
    assert.equal(existsSync(join(w.home, 'share-live.json')), false)
    const fresh = await w.controller.start()
    assert.equal(fresh.phase, 'approving')
    w.setPoll({ status: 'cancelled' })
    await untilPhase(w.controller, 'cancelled')
  } finally {
    await w.controller.dispose()
    w.close()
  }
  let clock = 0
  const timed = world({ now: () => clock })
  try {
    await timed.controller.start()
    clock = 600_001
    timed.setPoll({ status: 'pending' })
    await untilPhase(timed.controller, 'expired')
  } finally {
    await timed.controller.dispose()
    timed.close()
  }
  const off = world()
  try {
    await off.controller.start()
    await off.controller.cancel()
    assert.equal((await off.controller.status()).phase, 'off')
  } finally {
    await off.controller.dispose()
    off.close()
  }
})

test('a tunnel end followed at once by Start stops the old listener first and the new share goes live', async () => {
  const w = world()
  try {
    await goLive(w)
    w.holdStop()
    w.tunnels[0]?.options.onEnd?.('stopped')
    const starting = w.controller.start()
    await new Promise((r) => setTimeout(r, 20))
    // The start waits behind the end's listener stop instead of racing it.
    assert.equal(w.shared.start.length, 1)
    assert.equal(w.calls.filter((c) => c.startsWith('start:')).length, 0)
    w.releaseStop()
    assert.equal((await starting).phase, 'starting')
    assert.equal(w.shared.start.length, 2)
    assert.equal(w.shared.running, true)
    assert.equal(w.tunnels.length, 2)
    w.tunnels[1]?.options.onState?.('online')
    assert.equal((await w.controller.status()).phase, 'live')
  } finally {
    w.releaseStop()
    await w.controller.dispose()
    w.close()
  }
})

test('dispose ends a start already waiting in the queue: nothing goes live after it', async () => {
  const w = world()
  try {
    await goLive(w)
    const requests = w.calls.filter((c) => c === 'request').length
    w.holdStop()
    const stopping = w.controller.stop()
    const starting = w.controller.start()
    const disposing = w.controller.dispose()
    w.releaseStop()
    await stopping
    await disposing
    const late = await starting
    assert.equal(late.phase, 'off')
    assert.equal(late.available, false)
    assert.equal(w.shared.start.length, 1)
    assert.equal(w.tunnels.length, 1)
    assert.equal(w.shared.running, false)
    assert.equal(w.calls.filter((c) => c === 'request').length, requests)
  } finally {
    w.releaseStop()
    w.close()
  }
})

test('when webboxes.ai fails while live the status stays available; Stop closes locally and says it was not told', async () => {
  const w = world({ probeMs: 0 })
  try {
    await goLive(w)
    w.setAvailable(false)
    w.setStopFails(true)
    const seen = await w.controller.status()
    assert.equal(seen.phase, 'live')
    assert.equal(seen.available, true)
    const stopped = await w.controller.stop()
    assert.equal(stopped.phase, 'stopped')
    assert.equal(stopped.stopUnconfirmed, true)
    assert.equal(w.tunnels[0]?.stopped, true)
    assert.equal(w.shared.running, false)
    assert.equal(w.shared.stopped, 1)
    // The API back, Start again works at once even though the switch probe said off a moment ago.
    w.setStopFails(false)
    w.setAvailable(true)
    const again = await w.controller.start()
    assert.equal(again.phase, 'starting')
    assert.equal(again.stopUnconfirmed, undefined)
    assert.equal(w.tunnels.length, 2)
    assert.equal(w.shared.running, true)
  } finally {
    await w.controller.dispose()
    w.close()
  }
})

test('the plugin provides ctx.shareLive and its effect disposes it; an unreachable API reads as off', async () => {
  const root = new Context()
  const home = mkdtempSync(join(tmpdir(), 'share-live-plugin-'))
  try {
    root.provide('appInstance' as never, { home, name: 'Shop' } as never)
    root.provide(
      'sharedApp' as never,
      { describe: () => [], start: async () => 1, stop: async () => undefined } as never,
    )
    root.provide('nodeServer' as never, { hasAppGate: () => false } as never)
    await root.plugin(plugin, { api: 'http://127.0.0.1:1' }).await()
    const status = await (root.get('shareLive') as plugin.ShareLiveService).status()
    assert.equal(status.gate, false)
    await root.fiber.dispose()
    assert.equal(root.get('shareLive'), undefined)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
