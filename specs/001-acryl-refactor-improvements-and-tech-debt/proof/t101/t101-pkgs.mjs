// Usage: node t101-pkgs.mjs <node_modules dir>   JSON: per package (name@version at path): bytes, files, and bytes by kind (code,maps,types,tests,docs,native,other).
import { readdirSync, lstatSync, readFileSync, existsSync, realpathSync } from 'node:fs'
import { join, extname } from 'node:path'
const root = process.argv[2]
const pkgs = []
const seenReal = new Set()
function kindOf(rel, name) {
  const lower = rel.toLowerCase()
  if (name.endsWith('.map')) return 'maps'
  if (name.endsWith('.d.ts') || name.endsWith('.d.mts') || name.endsWith('.d.cts')) return 'types'
  if (/(^|\/)(tests?|__tests__|spec|specs|__mocks__|fixtures?)\//.test(lower) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(name)) return 'tests'
  if (/(^|\/)(docs?|examples?|samples?|demo)\//.test(lower) || /\.(md|markdown|txt)$/i.test(name) || /^(license|changelog|readme)/i.test(name)) return 'docs'
  if (/\.(node|so|dylib|dll|exe|a|wasm)$/.test(name) || /(^|\/)(prebuilds?|bin|build\/release)\//.test(lower) && !/\.[cm]?js$/.test(name)) return 'native'
  if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts')) return 'tssource'
  if (/\.([cm]?js|json|css|html|svg|png|ico|woff2?|ttf)$/.test(name)) return 'code'
  return 'other'
}
function sizeOf(dir, rel, acc, skipNested) {
  let ents; try { ents = readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of ents) {
    if (e.name === 'node_modules' && skipNested) continue
    const p = join(dir, e.name), r = rel ? rel + '/' + e.name : e.name
    if (e.isDirectory()) { sizeOf(p, r, acc, skipNested); continue }
    let st; try { st = lstatSync(p) } catch { continue }
    if (!st.isFile()) continue
    const k = kindOf(r, e.name)
    acc.bytes += st.size; acc.files++
    acc.kinds[k] = (acc.kinds[k] ?? 0) + st.size
    acc.kindFiles[k] = (acc.kindFiles[k] ?? 0) + 1
  }
}
function scan(nm, depth) {
  let ents; try { ents = readdirSync(nm, { withFileTypes: true }) } catch { return }
  for (const e of ents) {
    if (e.name.startsWith('.')) continue
    const p = join(nm, e.name)
    if (!e.isDirectory() && !e.isSymbolicLink()) continue
    if (e.name.startsWith('@')) { for (const s of readdirSync(p)) addPkg(join(p, s), e.name + '/' + s, depth); continue }
    addPkg(p, e.name, depth)
  }
}
function addPkg(p, name, depth) {
  let real = p; try { real = realpathSync(p) } catch { return }
  if (seenReal.has(real)) return
  seenReal.add(real)
  let version = '?'; try { version = JSON.parse(readFileSync(join(p, 'package.json'), 'utf8')).version } catch {}
  const acc = { name, version, path: p.slice(root.length + 1), depth, bytes: 0, files: 0, kinds: {}, kindFiles: {} }
  sizeOf(p, '', acc, true)
  pkgs.push(acc)
  if (existsSync(join(p, 'node_modules'))) scan(join(p, 'node_modules'), depth + 1)
}
scan(root, 0)
console.log(JSON.stringify(pkgs))
