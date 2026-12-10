// Usage: node kinds-scope.mjs <pkgs.json> <strace.log> <appRoot> <home> : (1) shipped kinds per scope, (2) files a boot writes outside node_modules.
import { readFileSync } from 'node:fs'
const [pkgsFile, logFile, appRoot, home] = process.argv.slice(2)
const pk = JSON.parse(readFileSync(pkgsFile, 'utf8'))
const mb = b => (b / 1048576).toFixed(1)
const kinds = ['code', 'tssource', 'maps', 'types', 'tests', 'docs', 'native', 'other']
for (const scope of ['@acryldev', '@deepseek-ai', '(all)']) {
  const sel = pk.filter(p => scope === '(all)' || p.name.startsWith(scope + '/'))
  const row = kinds.map(k => `${k} ${mb(sel.reduce((a, p) => a + (p.kinds[k] ?? 0), 0))}MB/${sel.reduce((a, p) => a + (p.kindFiles[k] ?? 0), 0)}f`)
  console.log(scope.padEnd(13), row.join('  '))
}
console.log('\n@acryldev packages: maps+tests+tssource MB each (top 12)')
for (const p of pk.filter(p => p.name.startsWith('@acryldev/')).map(p => ({ ...p, x: (p.kinds.maps ?? 0) + (p.kinds.tests ?? 0) + (p.kinds.tssource ?? 0) })).sort((a, b) => b.x - a.x).slice(0, 12))
  console.log('  ', p.name.padEnd(36), 'total', mb(p.bytes).padStart(5), 'maps', mb(p.kinds.maps ?? 0).padStart(5), 'tests', mb(p.kinds.tests ?? 0).padStart(5), 'ts src', mb(p.kinds.tssource ?? 0).padStart(5), 'docs', mb(p.kinds.docs ?? 0).padStart(5))
const writes = new Map()
for (const line of readFileSync(logFile, 'utf8').split('\n')) {
  const m = line.match(/openat\([^,]+, "([^"]+)", ([^)]*?)(?:, \d+)?\)\s+= \d+/)
  if (!m || !/O_WRONLY|O_RDWR|O_CREAT/.test(m[2])) continue
  const f = m[1]
  if (f.includes('/node_modules/') || f.startsWith('/dev/') || f.startsWith('/proc/') || f.startsWith('/tmp/')) continue
  const where = f.startsWith(appRoot) ? 'app:' + f.slice(appRoot.length) : f.startsWith(home) ? 'home:' + f.slice(home.length) : f
  writes.set(where, (writes.get(where) ?? 0) + 1)
}
console.log('\nfiles opened for writing during one boot (outside node_modules):', writes.size)
for (const [f, n] of [...writes].sort()) console.log('  ', n, f)
