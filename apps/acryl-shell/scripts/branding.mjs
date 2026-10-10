// What turns DeepSeek's shell and runtime tree into ACRYL at build time. DeepSeek's code is built from the pinned checkout and never edited in place:
// these rules run on the *copies* an ACRYL build assembles (the staged shell assets and the materialized `dsh` tree), before the tree is sealed.
// A rule that matches nothing fails the build, so an upstream change cannot silently leave DeepSeek's name or notice in the product.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

export const PRODUCT_NAME = 'ACRYL'
export const PRODUCT_TAGLINE = "Your agents' development environment"

/** Text rules for the shell's own assets (`lib`, `renderer`): its menus, About panel, dialogs and Welcome window are DeepSeek-named locale strings. */
export const SHELL_TEXT_RULES = [
  { files: /^lib\/(main\.js|preload-[a-z-]+\.cjs|welcome\/[^/]+\.(js|css))$/u, from: 'DeepSeek Harness', to: PRODUCT_NAME },
  { files: /^lib\/(main\.js|preload-[a-z-]+\.cjs)$/u, from: 'Build potential. Explore intelligence.', to: PRODUCT_TAGLINE },
  // The shell registers itself as the handler of `dsh://` links; an ACRYL install must not take that over from a DeepSeek Harness install.
  { files: /^lib\/main\.js$/u, from: 'app.setAsDefaultProtocolClient("dsh")', to: 'app.setAsDefaultProtocolClient("acryl")' },
  { files: /^lib\/main\.js$/u, from: '"dsh://open"', to: '"acryl://open"' },
  { files: /^lib\/main\.js$/u, from: '"dsh://open/"', to: '"acryl://open/"' },
]

/** Rules for packages in the runtime tree, by package-relative file. */
export const TREE_TEXT_RULES = [
  {
    // The empty conversation's headline is DeepSeek's slogan with a "Preview" badge; ACRYL shows its name and no badge.
    file: '@deepseek-ai/dsh-client-ui-conversation/lib/client.js',
    edits: [
      { from: '"hero.headline": "Into the Unknown"', to: `"hero.headline": "${PRODUCT_NAME}"` },
      { from: '"hero.headline": "探索未至之境"', to: `"hero.headline": "${PRODUCT_NAME}"` },
      { regex: /,\s*\(0, react_jsx_runtime\.jsx\)\("span", \{\s*className: HeroShell_module_css_default\.previewBadge,\s*children: t\("hero\.preview"\)\s*\}\)/u, to: '' },
    ],
  },
]

/** The repo's own pnpm patches (`patches/`, the single source for ACRYL's changes to DeepSeek packages) that apply to the shell's runtime tree. */
export const TREE_PATCHES = [
  // Settings > Models: the API address of a provider can be customised, and no DeepSeek preview notice is shown (ACRYL is not a DeepSeek product).
  '@deepseek-ai__dsh-client-ui-settings-models@0.2.0-rc.2.patch',
  // ACRYL's workspace drop target. (The browse dialog's native-picker button patch is not needed: DeepSeek's shell ships its own native picker.)
  '@deepseek-ai__dsh-client-ui-workspace@0.2.0-rc.2.patch',
]

function allFiles(root) {
  return readdirSync(root, { withFileTypes: true }).flatMap(entry => {
    const path = join(root, entry.name)
    return entry.isDirectory() ? allFiles(path) : [path]
  })
}

function replaceAll(text, edit) {
  if (edit.regex !== undefined) {
    const next = text.replace(edit.regex, edit.to)
    return next === text ? undefined : next
  }
  return text.includes(edit.from) ? text.replaceAll(edit.from, edit.to) : undefined
}

/**
 * The Welcome window's wordmark (a 472 x 40 image shown in light and dark appearance): ACRYL's mark and name where DeepSeek's logo was.
 * @param logoSvg - ACRYL's logo as a potrace SVG (one path in a flipped group).
 */
export function welcomeWordmark(logoSvg) {
  const path = /<path d="([^"]+)"/u.exec(logoSvg)?.[1]
  if (path === undefined) throw new Error('branding: the ACRYL logo SVG has no path')
  const ink = 'var(--dsw-alias-label-primary)'
  return `<svg width="472" height="40" viewBox="0 0 472 40" fill="none" xmlns="http://www.w3.org/2000/svg">
<style>
  :root { --dsw-alias-label-primary: #0f1115; }
  @media (prefers-color-scheme: dark) { :root { --dsw-alias-label-primary: #f9fafb; } }
</style>
<g transform="translate(152,0) scale(0.041)"><g transform="translate(0,976) scale(0.1,-0.1)"><path d="${path.replace(/\s+/gu, ' ')}" fill="${ink}"/></g></g>
<text x="210" y="30" font-family="Montserrat, -apple-system, 'Segoe UI', sans-serif" font-weight="600" font-size="30" letter-spacing="2" fill="${ink}">${PRODUCT_NAME}</text>
</svg>
`
}

/** Copy the shell's built assets (`lib`, `renderer`) into `destination` and brand the copies. `logoSvg` is ACRYL's logo for the Welcome wordmark. */
export function stageShellAssets(desktopDir, destination, logoSvg) {
  rmSync(destination, { recursive: true, force: true })
  mkdirSync(destination, { recursive: true })
  for (const folder of ['lib', 'renderer']) cpSync(join(desktopDir, folder), join(destination, folder), { recursive: true })
  writeFileSync(join(destination, 'renderer/assets/welcome-brand.svg'), welcomeWordmark(logoSvg))
  const matched = new Set()
  for (const file of allFiles(destination)) {
    const name = relative(destination, file).split('\\').join('/')
    let text
    for (const [index, rule] of SHELL_TEXT_RULES.entries()) {
      if (!rule.files.test(name)) continue
      text ??= readFileSync(file, 'utf8')
      const next = replaceAll(text, rule)
      if (next === undefined) continue
      text = next
      matched.add(index)
    }
    if (text !== undefined) writeFileSync(file, text)
  }
  const unmatched = SHELL_TEXT_RULES.filter((_rule, index) => !matched.has(index))
  if (unmatched.length > 0) throw new Error(`branding: shell rules matched nothing: ${unmatched.map(rule => JSON.stringify(rule.from)).join(', ')}`)
}

/** Brand and patch the materialized runtime tree (`<root>/node_modules`). */
export function brandRuntimeTree(treeRoot, patchesDir) {
  const modules = join(treeRoot, 'node_modules')
  for (const rule of TREE_TEXT_RULES) {
    const file = join(modules, rule.file)
    if (!existsSync(file)) throw new Error(`branding: ${rule.file} is not in the runtime tree`)
    let text = readFileSync(file, 'utf8')
    for (const edit of rule.edits) {
      const next = replaceAll(text, edit)
      if (next === undefined) throw new Error(`branding: ${rule.file} no longer contains ${edit.from ?? String(edit.regex)}`)
      text = next
    }
    writeFileSync(file, text)
  }
  for (const name of TREE_PATCHES) {
    const packageName = name.slice(0, name.indexOf('@0.')).replace('__', '/')
    const packageDir = join(modules, packageName)
    if (!existsSync(packageDir)) throw new Error(`branding: ${packageName} is not in the runtime tree`)
    // `--forward` refuses a patch that is already applied, so a rerun on a fresh tree is the only valid use; a rejected hunk fails the build.
    execFileSync('patch', ['-p1', '--forward', '--batch', '-d', packageDir, '-i', join(patchesDir, name)], { stdio: 'pipe' })
  }
}

