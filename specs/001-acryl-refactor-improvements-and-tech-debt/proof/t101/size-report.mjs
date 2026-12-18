import { readFileSync } from 'node:fs'
const j = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const mb = b => (b / 1048576).toFixed(1)
const all = { ...j.apps, ...Object.fromEntries(Object.entries(j.program).map(([k, v]) => ['program/' + k, v])) }
for (const [n, a] of Object.entries(all)) {
  console.log(n, 'files', a.files, 'MB', mb(a.bytes), 'unique-when-alone', mb(a.uniqueBytes))
  for (const [g, x] of Object.entries(a.groups).sort((p, q) => q[1].bytes - p[1].bytes).slice(0, 8)) console.log('   ', g.padEnd(16), String(x.files).padStart(6), mb(x.bytes).padStart(8))
}
console.log('ALL (apps + program, hard links counted once) MB', mb(j.totalUniqueBytesAllApps))
