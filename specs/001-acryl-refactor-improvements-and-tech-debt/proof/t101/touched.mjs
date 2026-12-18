// Usage: node touched.mjs <strace.log> <pkgs.json> : which packages' files a boot actually opened.
import { readFileSync, statSync } from 'node:fs'
const [logFile, pkgsFile] = process.argv.slice(2)
const pkgs = JSON.parse(readFileSync(pkgsFile, 'utf8'))
const mb = b => (b / 1048576).toFixed(1)
const opened = new Set()
for (const line of readFileSync(logFile, 'utf8').split('\n')) {
  const m = line.match(/openat\([^,]+, "([^"]+)", ([^)]*)\)\s+= (\d+)/)
  if (m && m[1].includes('/node_modules/')) opened.add(m[1])
}
const byPkg = new Map()
for (const f of opened) {
  const i = f.lastIndexOf('/node_modules/')
  const rest = f.slice(i + 14).split('/')
  const name = rest[0].startsWith('@') ? rest[0] + '/' + rest[1] : rest[0]
  const inner = rest.slice(rest[0].startsWith('@') ? 2 : 1).join('/')
  let size = 0; try { const st = statSync(f); if (!st.isFile()) continue; size = st.size } catch { continue }
  const o = byPkg.get(name) ?? { files: 0, bytes: 0, code: 0 }
  o.files++; o.bytes += size; if (inner !== 'package.json') o.code++
  byPkg.set(name, o)
}
const total = {}; for (const p of pkgs) { const t = total[p.name] ??= { bytes: 0, files: 0 }; t.bytes += p.bytes; t.files += p.files }
let allBytes = 0, allFiles = 0, loadedBytes = 0, loadedFiles = 0, openedBytes = 0, openedFiles = 0, loadedPkgs = 0
for (const [n, t] of Object.entries(total)) { allBytes += t.bytes; allFiles += t.files; const o = byPkg.get(n); if (o) { openedBytes += o.bytes; openedFiles += o.files; if (o.code) { loadedPkgs++; loadedBytes += t.bytes; loadedFiles += t.files } } }
console.log('unique package names', Object.keys(total).length, 'with code opened', loadedPkgs)
console.log('files opened from node_modules:', openedFiles, 'of', allFiles, '(' + (openedFiles / allFiles * 100).toFixed(1) + '%)', 'bytes', mb(openedBytes), 'of', mb(allBytes), 'MB (' + (openedBytes / allBytes * 100).toFixed(1) + '%)')
const untouched = Object.entries(total).filter(([n]) => !(byPkg.get(n)?.code)).map(([n, t]) => ({ n, ...t }))
console.log('packages with no code file opened:', untouched.length, 'bytes', mb(untouched.reduce((a, x) => a + x.bytes, 0)), 'MB files', untouched.reduce((a, x) => a + x.files, 0))
const sc = {}; for (const u of untouched) { const s = u.n.startsWith('@') ? u.n.split('/')[0] : '(unscoped)'; const o = sc[s] ??= { b: 0, f: 0, n: 0 }; o.b += u.bytes; o.f += u.files; o.n++ }
console.log('UNOPENED BY SCOPE:'); for (const [s, o] of Object.entries(sc).sort((a, b) => b[1].b - a[1].b).slice(0, 10)) console.log('  ', s.padEnd(20), mb(o.b).padStart(7), 'MB', String(o.f).padStart(6), 'files', o.n, 'pkgs')
console.log('TOP UNOPENED PACKAGES:'); for (const u of untouched.sort((a, b) => b.bytes - a.bytes).slice(0, 30)) console.log('  ', u.n.padEnd(52), mb(u.bytes).padStart(7), 'MB', String(u.files).padStart(6), 'files')
const partial = Object.entries(total).filter(([n]) => byPkg.get(n)?.code).map(([n, t]) => ({ n, ...t, op: byPkg.get(n).files, ob: byPkg.get(n).bytes })).sort((a, b) => (b.bytes - b.ob) - (a.bytes - a.ob)).slice(0, 15)
console.log('LOADED PACKAGES, MOST BYTES NOT OPENED:'); for (const p of partial) console.log('  ', p.n.padEnd(48), 'opened', mb(p.ob).padStart(6), 'of', mb(p.bytes).padStart(6), 'MB;', p.op, 'of', p.files, 'files')
