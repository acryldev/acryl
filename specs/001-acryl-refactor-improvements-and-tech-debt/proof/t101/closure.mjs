// Usage: node closure.mjs <app folder> <pkgs.json>  : for each direct dependency of the app, the packages only it brings (exclusive), from the installed lock.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const [app, pkgsFile] = process.argv.slice(2)
const lock = JSON.parse(readFileSync(join(app, 'node_modules/.package-lock.json'), 'utf8')).packages
const sizes = new Map(JSON.parse(readFileSync(pkgsFile, 'utf8')).map(p => [p.path, p]))
const mb = b => (b / 1048576).toFixed(1)
const key = p => 'node_modules/' + p.replaceAll('/node_modules/', '/node_modules/')
const resolveDep = (fromPath, name) => {
  // fromPath like "a/node_modules/b" or "a"; look in nested node_modules going up
  let base = fromPath
  for (;;) {
    const cand = base ? `${base}/node_modules/${name}` : name
    if (lock['node_modules/' + cand]) return cand
    if (!base) return undefined
    const i = base.lastIndexOf('/node_modules/')
    base = i >= 0 ? base.slice(0, i) : ''
  }
}
const pkgJson = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'))
const roots = { ...pkgJson.dependencies, ...pkgJson.devDependencies, ...pkgJson.optionalDependencies }
const closureOf = name => {
  const start = resolveDep('', name); if (!start) return new Set()
  const seen = new Set(); const stack = [start]
  while (stack.length) {
    const p = stack.pop(); if (seen.has(p)) continue; seen.add(p)
    const e = lock['node_modules/' + p]; if (!e) continue
    for (const d of Object.keys({ ...e.dependencies, ...e.optionalDependencies, ...e.peerDependencies })) { const r = resolveDep(p, d); if (r) stack.push(r) }
  }
  return seen
}
const closures = {}; for (const r of Object.keys(roots)) closures[r] = closureOf(r)
const count = new Map(); for (const s of Object.values(closures)) for (const p of s) count.set(p, (count.get(p) ?? 0) + 1)
const bytesOf = set => { let b = 0, f = 0; for (const p of set) { const x = sizes.get(p); if (x) { b += x.bytes; f += x.files } } return { b, f } }
const rows = Object.entries(closures).map(([r, s]) => { const ex = new Set([...s].filter(p => count.get(p) === 1)); return { r, dev: !!pkgJson.devDependencies?.[r] && !pkgJson.dependencies?.[r], n: s.size, all: bytesOf(s), excl: bytesOf(ex), exclN: ex.size } })
console.log('direct deps', rows.length, '; every installed package reachable from them:', new Set([...Object.values(closures).flatMap(s => [...s])]).size, 'of', sizes.size)
console.log('ROOT'.padEnd(46), 'closure MB (pkgs)'.padStart(20), 'only-this-root MB (pkgs, files)'.padStart(34))
for (const r of rows.sort((a, b) => b.excl.b - a.excl.b)) console.log((r.r + (r.dev ? ' [dev]' : '')).padEnd(46), `${mb(r.all.b)} (${r.n})`.padStart(20), `${mb(r.excl.b)} (${r.exclN}, ${r.excl.f})`.padStart(34))
// the @deepseek-ai packages: which roots bring them
const ds = [...sizes.values()].filter(p => p.name.startsWith('@deepseek-ai/'))
const dsBy = {}; for (const p of ds) { const who = Object.entries(closures).filter(([, s]) => s.has(p.path)).map(([r]) => r); const k = who.length ? who.join(' + ') : '(not reachable from the app roots)'; const o = dsBy[k] ??= { n: 0, b: 0 }; o.n++; o.b += p.bytes }
console.log('\n@deepseek-ai packages by the direct dependency(ies) that bring them:'); for (const [k, o] of Object.entries(dsBy).sort((a, b) => b[1].b - a[1].b)) console.log('  ', String(o.n).padStart(4), 'pkgs', mb(o.b).padStart(6), 'MB  ', k.slice(0, 200))
