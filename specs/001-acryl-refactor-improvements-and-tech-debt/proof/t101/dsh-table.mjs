// Usage: node dsh-table.mjs <pkgs.json> <refs.txt> <strace-a.log> [strace-b.log]  : each @deepseek-ai package, its size, boot-loaded?, referenced by ACRYL source?
import { readFileSync } from 'node:fs'
const [pkgsFile, refsFile, ...logs] = process.argv.slice(2)
const pkgs = JSON.parse(readFileSync(pkgsFile, 'utf8')).filter(p => p.name.startsWith('@deepseek-ai/') && p.depth === 0)
const refs = new Map(readFileSync(refsFile, 'utf8').split('\n').filter(Boolean).map(l => { const m = l.trim().match(/^(\d+)\s+(\S+)/); return [m[2], Number(m[1])] }))
const loaded = logs.map(f => {
  const set = new Set()
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/openat\([^,]+, "([^"]+)", [^)]*\)\s+= (\d+)/)
    if (!m || !m[1].includes('/node_modules/@deepseek-ai/')) continue
    const rest = m[1].slice(m[1].lastIndexOf('/node_modules/@deepseek-ai/') + 27).split('/')
    if (rest.slice(1).join('/') !== 'package.json') set.add('@deepseek-ai/' + rest[0])
  }
  return set
})
const mb = b => (b / 1048576).toFixed(2)
const rows = pkgs.map(p => ({ n: p.name, b: p.bytes, f: p.files, load: loaded.map(s => s.has(p.name)), ref: refs.get(p.name) ?? 0 }))
const tot = r => r.reduce((a, x) => a + x.b, 0)
console.log('installed @deepseek-ai packages:', rows.length, mb(tot(rows)), 'MB', rows.reduce((a, x) => a + x.f, 0), 'files')
const anyLoaded = r => r.load.some(Boolean)
const g = (name, f) => { const r = rows.filter(f); console.log(name.padEnd(62), String(r.length).padStart(4), 'pkgs', mb(tot(r)).padStart(7), 'MB', String(r.reduce((a, x) => a + x.f, 0)).padStart(6), 'files') }
g('loaded in every boot', r => r.load.every(Boolean))
g('loaded in some boot', r => anyLoaded(r) && !r.load.every(Boolean))
g('never loaded in a boot', r => !anyLoaded(r))
g('never loaded AND not named anywhere in ACRYL source', r => !anyLoaded(r) && r.ref === 0)
g('never loaded BUT named in ACRYL source', r => !anyLoaded(r) && r.ref > 0)
console.log('\nNEVER LOADED IN A BOOT, by size (name, MB, files, source refs):')
for (const r of rows.filter(r => !anyLoaded(r)).sort((a, b) => b.b - a.b).slice(0, 45)) console.log('  ', r.n.padEnd(54), mb(r.b).padStart(6), String(r.f).padStart(5), 'refs', r.ref)
console.log('\nLOADED, by size:')
for (const r of rows.filter(anyLoaded).sort((a, b) => b.b - a.b).slice(0, 15)) console.log('  ', r.n.padEnd(54), mb(r.b).padStart(6), String(r.f).padStart(5), 'loaded', r.load.map(x => x ? 'Y' : 'n').join(''), 'refs', r.ref)
