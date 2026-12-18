// Usage: node t101-size.mjs <acrylHome> <appFolder>...   Prints JSON: per-app bytes/files by top folder, hard-link aware.
import { readdirSync, lstatSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const [home, ...apps] = process.argv.slice(2)
function walk(dir, out, rel = '') {
  let ents; try { ents = readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of ents) {
    const p = join(dir, e.name), r = rel ? rel + '/' + e.name : e.name
    if (e.isDirectory()) { walk(p, out, r); continue }
    let st; try { st = lstatSync(p) } catch { continue }
    if (!st.isFile() && !st.isSymbolicLink()) continue
    out.push({ r, size: st.size, key: st.dev + ':' + st.ino })
  }
}
function summarize(root) {
  const files = []; walk(root, files)
  const groups = {}
  for (const f of files) {
    const g = top(f.r)
    const o = groups[g] ??= { files: 0, bytes: 0 }
    o.files++; o.bytes += f.size
  }
  const uniq = new Map(); for (const f of files) uniq.set(f.key, f.size)
  return { files: files.length, bytes: files.reduce((a, f) => a + f.size, 0), uniqueBytes: [...uniq.values()].reduce((a, b) => a + b, 0), groups, keys: uniq }
}
const top = r => { const p = r.split('/'); return p.length === 1 ? '(root files)' : p[0] }
const out = { apps: {}, program: {} }
const allKeys = new Map()
for (const a of apps) {
  const s = summarize(a)
  for (const [k, v] of s.keys) allKeys.set(k, v)
  delete s.keys
  out.apps[a.split('/').pop()] = s
}
const programDir = join(home, 'program')
if (existsSync(programDir)) for (const v of readdirSync(programDir)) {
  const s = summarize(join(programDir, v)); for (const [k, x] of s.keys) allKeys.set(k, x); delete s.keys; out.program[v] = s
}
out.totalUniqueBytesAllApps = [...allKeys.values()].reduce((a, b) => a + b, 0)
console.log(JSON.stringify(out))
