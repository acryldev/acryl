/**
 * What a product's package.json declares (spec 049's product split): the app's own dependency specs, plus every installed package at the version that is
 * in the bundle. A local package (`file:`, `link:`: a branch, a team's tarball, a folder) keeps the app's own spec instead of the installed version, or the
 * product would claim the registry's version while carrying the local tree (or the reverse); the packager's runtime (`electron`) is never declared from the
 * install.
 */
export const isLocalSpec = (spec) => typeof spec === 'string' && /^(?:file|link):/u.test(spec)

/**
 * The product's dependencies: `appDependencies` (the app's package.json dependencies) with the non-local installed packages declared at `installed`
 * versions, and an override (frame/packages.json `omit`, the LibreOffice placeholder) winning where there is one.
 */
export function productDependencies(
  appDependencies = {},
  installed = {},
  overrides = {},
  runtime = 'electron',
) {
  const declared = {}
  for (const [name, version] of Object.entries(installed)) {
    if (name === runtime) continue
    if (isLocalSpec(appDependencies[name])) continue
    if (typeof overrides[name] === 'string') declared[name] = overrides[name]
    else if (typeof version === 'string') declared[name] = version
  }
  return { dependencies: { ...appDependencies, ...declared }, declared: Object.keys(declared) }
}
