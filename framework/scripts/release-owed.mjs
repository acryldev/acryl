#!/usr/bin/env node
// Helpers for release-local.sh:
//   node scripts/release-owed.mjs list --workspace <tsv> --repo <dir> --releasing "<names>"
//   node scripts/release-owed.mjs pins
// `list` prints the owed @acryldev packages (name, version, folder, pkg tag) in dependency order, one per line.
// `pins` checks every @acryldev pin of Control Center and ADE main on npm before a release says it is done.
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { missingProductPins, owedListing, productPins, workspaceDir } from './lib/release-owed.mjs'

const execFileAsync = promisify(execFile)
const args = process.argv.slice(2)
const command = args[0]
const flag = (name) => {
  const at = args.indexOf(name)
  return at === -1 ? undefined : args[at + 1]
}
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const PRODUCTS = [
  { name: 'Control Center', repo: 'acrylblends/63-acryl-control-center' },
  { name: 'ADE', repo: 'acrylblends/05-acryl-ade' },
]

/** Whether npm resolves the spec (an exact version or a range); any failure answers false. */
async function onNpm(spec) {
  try {
    const { stdout } = await execFileAsync(npm, ['view', spec, 'version'], { encoding: 'utf8' })
    return stdout.trim() !== ''
  } catch {
    return false
  }
}

async function mapLimited(items, limit, run) {
  const result = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      for (;;) {
        const index = next
        next += 1
        if (index >= items.length) return
        result[index] = await run(items[index])
      }
    }),
  )
  return result
}

async function list() {
  const workspaceFile = flag('--workspace')
  const repo = flag('--repo')
  if (workspaceFile === undefined || repo === undefined) {
    throw new Error(
      'usage: release-owed.mjs list --workspace <tsv> --repo <dir> --releasing "<names>"',
    )
  }
  const releasing = (flag('--releasing') ?? '').split(/\s+/).filter(Boolean)
  const packages = readFileSync(workspaceFile, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, given] = line.split('\t')
      const dir = workspaceDir(repo, given)
      const manifest = JSON.parse(readFileSync(resolve(repo, dir, 'package.json'), 'utf8'))
      return { name, version: manifest.version, dir, manifest }
    })
    .filter((entry) => entry.name.startsWith('@acryldev/'))
  const presence = await mapLimited(packages, 8, async (entry) => ({
    name: entry.name,
    present: await onNpm(`${entry.name}@${entry.version}`),
  }))
  const onNpmByName = new Map(presence.map((entry) => [entry.name, entry.present]))
  const listed = owedListing(packages, {
    onNpm: (name) => onNpmByName.get(name) === true,
    releasing,
    dependenciesOf: (entry) =>
      [
        ...Object.keys(entry.manifest.dependencies ?? {}),
        ...Object.keys(entry.manifest.peerDependencies ?? {}),
        ...Object.keys(entry.manifest.optionalDependencies ?? {}),
      ].filter((name) => name.startsWith('@acryldev/')),
  })
  for (const entry of listed)
    console.log(`${entry.name}\t${entry.version}\t${entry.dir}\t${entry.tag}`)
}

async function pins() {
  const missing = []
  let failed = false
  for (const product of PRODUCTS) {
    const url = `https://raw.githubusercontent.com/${product.repo}/main/package.json`
    let manifest
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
      if (!response.ok) throw new Error(`answered ${response.status}`)
      manifest = await response.json()
    } catch (error) {
      console.error(`${product.name}: could not read its package.json (${error.message})`)
      failed = true
      continue
    }
    const checks = productPins(manifest)
    const found = await mapLimited(checks, 8, (pin) => onNpm(`${pin.name}@${pin.range}`))
    const present = new Map(checks.map((pin, index) => [`${pin.name}@${pin.range}`, found[index]]))
    const missingHere = missingProductPins(
      checks,
      (name, range) => present.get(`${name}@${range}`) === true,
    )
    missing.push(...missingHere.map((pin) => ({ product: product.name, ...pin })))
    if (missingHere.length === 0)
      console.log(`${product.name}: ${checks.length} @acryldev pins on npm`)
  }
  if (missing.length > 0) {
    failed = true
    for (const pin of missing)
      console.error(`${pin.product}: ${pin.name}@${pin.range} is not on npm`)
  }
  if (failed) process.exitCode = 1
}

try {
  if (command === 'list') await list()
  else if (command === 'pins') await pins()
  else throw new Error('usage: release-owed.mjs list|pins')
} catch (error) {
  console.error(`release-owed: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
