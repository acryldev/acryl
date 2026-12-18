import { readFileSync } from 'node:fs'
const pk = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const mb = b => (b / 1048576).toFixed(1)
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0)
const total = sum(pk, p => p.bytes)
console.log('packages (incl nested copies):', pk.length, 'bytes MB', mb(total), 'files', sum(pk, p => p.files))
const kinds = {}; const kf = {}
for (const p of pk) for (const [k, v] of Object.entries(p.kinds)) { kinds[k] = (kinds[k] ?? 0) + v; kf[k] = (kf[k] ?? 0) + (p.kindFiles[k] ?? 0) }
console.log('BY KIND:'); for (const [k, v] of Object.entries(kinds).sort((a, b) => b[1] - a[1])) console.log('  ', k.padEnd(9), mb(v).padStart(8), 'MB', String(kf[k]).padStart(7), 'files', (v / total * 100).toFixed(1) + '%')
console.log('TOP 40 PACKAGES:'); for (const p of [...pk].sort((a, b) => b.bytes - a.bytes).slice(0, 40)) console.log('  ', (p.name + '@' + p.version).padEnd(52), mb(p.bytes).padStart(7), 'MB', String(p.files).padStart(6), 'files', p.depth ? '(nested ' + p.path + ')' : '')
// scopes
const scope = {}; for (const p of pk) { const s = p.name.startsWith('@') ? p.name.split('/')[0] : '(unscoped)'; const o = scope[s] ??= { b: 0, f: 0, n: 0 }; o.b += p.bytes; o.f += p.files; o.n++ }
console.log('BY SCOPE:'); for (const [s, o] of Object.entries(scope).sort((a, b) => b[1].b - a[1].b).slice(0, 12)) console.log('  ', s.padEnd(22), mb(o.b).padStart(8), 'MB', String(o.f).padStart(6), 'files', o.n, 'pkgs')
// duplicates: same name, >1 distinct version/location
const byName = {}; for (const p of pk) (byName[p.name] ??= []).push(p)
const dups = Object.entries(byName).filter(([, v]) => v.length > 1).map(([n, v]) => ({ n, copies: v.length, versions: [...new Set(v.map(x => x.version))], bytes: sum(v, x => x.bytes), extra: sum(v, x => x.bytes) - Math.max(...v.map(x => x.bytes)) }))
console.log('DUPLICATE NAMES:', dups.length, 'extra MB if only the largest copy stayed:', mb(sum(dups, d => d.extra)))
for (const d of dups.sort((a, b) => b.extra - a.extra).slice(0, 15)) console.log('  ', d.n.padEnd(40), d.copies, 'copies', d.versions.join(','), 'extra', mb(d.extra), 'MB')
