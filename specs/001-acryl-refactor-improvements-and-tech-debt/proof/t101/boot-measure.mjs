// Usage: node boot-measure.mjs <appFolder> <runs> [--strace <file>]   Boots `npm run dev` headless on a free port, scratch HOME only (set by the caller).
import { spawn, execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'

const [app, runsArg, ...rest] = process.argv.slice(2)
const runs = Number(runsArg ?? 1)
const straceIdx = rest.indexOf('--strace')
const straceFile = straceIdx >= 0 ? rest[straceIdx + 1] : undefined
const sleep = ms => new Promise(r => setTimeout(r, ms))

function sessionPids(sid) {
  const out = []
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue
    try { const st = readFileSync(`/proc/${d}/stat`, 'utf8'); const f = st.slice(st.lastIndexOf(')') + 2).split(' '); if (Number(f[3]) === sid) out.push(Number(d)) } catch {}
  }
  return out
}
function mem(pid) {
  try {
    const s = readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8')
    const g = k => Number((s.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm')) ?? [])[1] ?? 0)
    return { rss: g('Rss'), pss: g('Pss') }
  } catch { return { rss: 0, pss: 0 } }
}
function comm(pid) { try { return readFileSync(`/proc/${pid}/comm`, 'utf8').trim() } catch { return '?' } }

async function once() {
  const cmd = straceFile ? 'strace' : 'npm'
  const args = straceFile ? ['-f', '-e', 'trace=openat,execve', '-o', straceFile, 'npm', 'run', 'dev'] : ['run', 'dev']
  const t0 = performance.now()
  const child = spawn(cmd, args, { cwd: app, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ACRYLBLENDS_PORT: '0', BROWSER: 'none' } })
  const sid = child.pid
  let log = ''
  let url
  let tListen
  const onData = d => { log += d; const m = log.match(/host: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/); if (m && !url) { url = m[1]; tListen = performance.now() - t0 } }
  child.stdout.on('data', onData); child.stderr.on('data', onData)
  const res = { }
  try {
    for (let i = 0; i < 600 && !url; i++) await sleep(100)
    if (!url) throw new Error('no listen line in 60 s: ' + log.slice(-300))
    res.listenMs = Math.round(tListen)
    const base = new URL(url).origin
    const t1 = performance.now()
    const r1 = await fetch(url, { redirect: 'manual' })
    const cookie = (r1.headers.getSetCookie?.() ?? []).map(c => c.split(';')[0]).join('; ')
    const loc = r1.headers.get('location')
    const page = loc ? await fetch(new URL(loc, base), { headers: { cookie } }) : r1
    const html = await page.text()
    res.firstHtmlMs = Math.round(performance.now() - t1)
    res.pageStatus = page.status
    res.htmlBytes = html.length
    const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|mjs|css)[^"]*)"/g)].map(m => m[1])
    let jsBytes = 0, cssBytes = 0, nAssets = 0
    const t2 = performance.now()
    await Promise.all(assets.map(async a => {
      try { const r = await fetch(new URL(a, base), { headers: { cookie } }); const b = (await r.arrayBuffer()).byteLength; nAssets++; if (/\.css/.test(a)) cssBytes += b; else jsBytes += b } catch {}
    }))
    res.assets = nAssets; res.jsBytes = jsBytes; res.cssBytes = cssBytes; res.assetsMs = Math.round(performance.now() - t2)
    await sleep(8000)
    const pids = sessionPids(sid)
    let rss = 0, pss = 0; const procs = []
    for (const p of pids) { const m = mem(p); rss += m.rss; pss += m.pss; procs.push(`${comm(p)}:${Math.round(m.pss / 1024)}M`) }
    res.processes = pids.length; res.rssMB = Math.round(rss / 1024); res.pssMB = Math.round(pss / 1024); res.procs = procs.join(' ')
  } finally {
    try { process.kill(-sid, 'SIGTERM') } catch {}
    await sleep(2000)
    try { process.kill(-sid, 'SIGKILL') } catch {}
    await sleep(300)
    res.left = sessionPids(sid).length
  }
  return res
}
const all = []
for (let i = 0; i < runs; i++) { const r = await once(); all.push(r); console.log(JSON.stringify(r)) }
