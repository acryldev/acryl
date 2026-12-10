// Usage: node desk-measure.mjs <appFolder> <runs>   `npm run desktop` under a private Xvfb, CDP on a random high loopback port, scratch HOME set by the caller.
import { spawn } from 'node:child_process'
import { readFileSync, readdirSync, existsSync, rmSync } from 'node:fs'
import net from 'node:net'

const [app, runsArg] = process.argv.slice(2)
const runs = Number(runsArg ?? 1)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const X = process.env.XROOT
const display = ':147'
const freePort = () => new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)) }) })
// Electron leaves the npm session (its own setsid), so the app's processes are the ones whose environment carries this scratch HOME.
const homeTag = `HOME=${process.env.HOME}\0`
function sessionPids() {
  const out = []
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d) || Number(d) === process.pid) continue
    let hit = false
    try { hit = readFileSync(`/proc/${d}/environ`, 'latin1').includes(homeTag) } catch {}
    // Chromium's processes are not dumpable (environ unreadable); their command line names the scratch folder (binary or user data dir).
    if (!hit) try { hit = readFileSync(`/proc/${d}/cmdline`, 'latin1').includes('/scratch-t101/') && !readFileSync(`/proc/${d}/cmdline`, 'latin1').includes('desk-measure') } catch {}
    if (hit) out.push(Number(d))
  }
  return out
}
const killAll = sig => { for (const p of sessionPids()) try { process.kill(p, sig) } catch {} }
const mem = pid => { try { const s = readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'); const g = k => Number((s.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm')) ?? [])[1] ?? 0); return { rss: g('Rss'), pss: g('Pss') } } catch { return { rss: 0, pss: 0 } } }
const comm = pid => { try { return readFileSync(`/proc/${pid}/comm`, 'utf8').trim() } catch { return '?' } }

async function cdp(wsUrl, expr) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    const t = setTimeout(() => { try { ws.close() } catch {}; reject(new Error('cdp timeout')) }, 5000)
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }))
    ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id === 1) { clearTimeout(t); ws.close(); resolve(d.result?.result?.value) } }
    ws.onerror = e => { clearTimeout(t); reject(new Error('ws error')) }
  })
}

async function once() {
  rmSync('/tmp/.X147-lock', { force: true })
  const xv = spawn(`${X}/usr/bin/Xvfb`, [display, '-screen', '0', '1280x800x24', '-nolisten', 'tcp', '-xkbdir', `${X}/usr/share/X11/xkb`], { detached: true, stdio: 'ignore', env: { ...process.env, LD_LIBRARY_PATH: `${X}/usr/lib/x86_64-linux-gnu` } })
  await sleep(1500)
  const port = await freePort()
  const t0 = Date.now()
  const child = spawn('npm', ['run', 'desktop', '--', `--remote-debugging-port=${port}`], { cwd: app, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DISPLAY: display, ACRYLBLENDS_PORT: '0' } })
  const sid = child.pid
  let log = ''; child.stdout.on('data', d => { log += d }); child.stderr.on('data', d => { log += d })
  const res = {}
  try {
    let target
    for (let i = 0; i < 900 && !res.fcpMs; i++) {
      await sleep(100)
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
        target = list.find(t => t.type === 'page' && /^http:\/\/127\.0\.0\.1:/.test(t.url))
        if (!target) continue
        if (!res.pageTargetMs) res.pageTargetMs = Date.now() - t0
        const v = await cdp(target.webSocketDebuggerUrl, `JSON.stringify({o: performance.timeOrigin, paint: performance.getEntriesByType('paint').map(p=>[p.name,p.startTime]), nav: performance.getEntriesByType('navigation').map(n=>[n.domContentLoadedEventEnd,n.loadEventEnd]), lcp: 0, res: performance.getEntriesByType('resource').length, jsKB: Math.round(performance.getEntriesByType('resource').reduce((a,r)=>a+(r.transferSize||0),0)/1024), ready: document.readyState, ttl: document.title, body: document.body ? document.body.innerText.length : -1})`)
        const o = JSON.parse(v)
        const fcp = o.paint.find(p => p[0] === 'first-contentful-paint')
        if (fcp && o.body > 0) { res.fcpMs = Math.round(o.o + fcp[1] - t0); res.dclMs = Math.round(o.o + o.nav[0][0] - t0); res.loadMs = Math.round(o.o + o.nav[0][1] - t0); res.resources = o.res; res.transferKB = o.jsKB; res.title = o.ttl }
      } catch {}
    }
    if (!res.fcpMs) { res.error = 'no first paint in 90 s'; res.logTail = log.slice(-400) }
    await sleep(8000)
    const pids = sessionPids()
    let rss = 0, pss = 0; const by = {}
    for (const p of pids) { const m = mem(p); rss += m.rss; pss += m.pss; const c = comm(p); by[c] = (by[c] ?? 0) + m.pss }
    res.processes = pids.length; res.rssMB = Math.round(rss / 1024); res.pssMB = Math.round(pss / 1024)
    res.byProc = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, v]) => `${c}:${Math.round(v / 1024)}M`).join(' ')
  } finally {
    try { process.kill(-sid, 'SIGTERM') } catch {}
    killAll('SIGTERM')
    await sleep(3000)
    try { process.kill(-sid, 'SIGKILL') } catch {}
    killAll('SIGKILL')
    try { process.kill(-xv.pid, 'SIGTERM') } catch {}
    await sleep(500)
    res.left = sessionPids().length
  }
  return res
}
for (let i = 0; i < runs; i++) console.log(JSON.stringify(await once()))
