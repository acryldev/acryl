import { isAbsolute, relative, resolve } from 'node:path'

/**
 * The @acryldev packages a release still owes after its closure: public packages on the release commit whose version npm lacks,
 * that the closure (CLI, creator and its dependencies) does not publish. Pure parts only, so the listing is tested without npm.
 */

/** A package folder relative to the repository root, whether the workspace list gave it relative or absolute. */
export function workspaceDir(repo, dir) {
  return relative(repo, isAbsolute(dir) ? dir : resolve(repo, dir))
}

/** The tag whose push makes npm-publish.yml pack and publish one package outside the framework's release. */
export function pkgTag(entry) {
  return `pkg/${entry.dir}/v${entry.version}`
}

/** Public @acryldev packages whose exact name@version npm lacks, excluding the packages the closure publishes. */
export function owedPackages(packages, { onNpm, releasing = [] }) {
  const published = new Set(releasing)
  return packages
    .filter((entry) => entry.name.startsWith('@acryldev/') && !published.has(entry.name))
    .filter((entry) => !onNpm(entry.name, entry.version))
    .sort((left, right) => left.name.localeCompare(right.name))
}

/** Dependency-first order for owed packages; dependencies outside the owed set are not edges; a cycle throws. */
export function orderForPublish(entries, dependenciesOf = () => []) {
  const byName = new Map(entries.map((entry) => [entry.name, entry]))
  const state = new Map()
  const ordered = []
  const visit = (entry, stack) => {
    const seen = state.get(entry.name)
    if (seen === 2) return
    if (seen === 1)
      throw new Error(
        `dependency cycle among owed packages: ${[...stack, entry.name].join(' -> ')}`,
      )
    state.set(entry.name, 1)
    const next = [...new Set(dependenciesOf(entry))]
      .filter((name) => name !== entry.name && byName.has(name))
      .sort()
    for (const name of next) visit(byName.get(name), [...stack, entry.name])
    state.set(entry.name, 2)
    ordered.push(entry)
  }
  for (const entry of [...entries].sort((left, right) => left.name.localeCompare(right.name)))
    visit(entry, [])
  return ordered
}

/** The complete owed listing: owed packages in dependency order, each with its pkg tag. */
export function owedListing(packages, { onNpm, releasing = [], dependenciesOf = () => [] }) {
  return orderForPublish(owedPackages(packages, { onNpm, releasing }), dependenciesOf).map(
    (entry) => ({
      ...entry,
      tag: pkgTag(entry),
    }),
  )
}

/** The @acryldev dependency pins of a product's package.json (Control Center, ADE), in dependency fields only. */
export function productPins(manifest) {
  const pins = []
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [name, range] of Object.entries(manifest[field] ?? {})) {
      if (name.startsWith('@acryldev/')) pins.push({ name, range: String(range) })
    }
  }
  return pins.sort(
    (left, right) => left.name.localeCompare(right.name) || left.range.localeCompare(right.range),
  )
}

/** The pins that no npm version (or no version within their range) resolves. */
export function missingProductPins(pins, resolves) {
  return pins.filter((pin) => !resolves(pin.name, pin.range))
}
