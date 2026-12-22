// A packed file must never carry the machine path of the checkout it was built in: an absolute home path makes the
// tarball depend on who built it and leaks their user folder. The check covers macOS/Linux homes and Windows drive paths,
// including Markdown files: a README or CHANGELOG is exactly where a builder's path leaks. Placeholder home names that
// cannot be a real builder's folder are allowed in examples.
// (spec 049 T027; the frame's UI CSS-module names already hash from the package-relative path in plugins/ui/build/css-modules-plugin.ts.)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/** Home folder names that are examples only, never a real builder's home. Compared lower-case. */
const PLACEHOLDER_HOMES = new Set(['app', 'user', 'you', 'me', 'name', '<name>', '<user>', '$user'])

/** `/Users/<name>`, `/home/<name>` and `C:\Users\<name>` (also JSON-escaped `C:\\Users\\<name>` and `C:/Users/<name>`), with the path tail captured. */
const HOME_PATH =
  /(?:(?<![.\w-])\/(?:Users|home)\/|(?<![\w])[A-Za-z]:[\\/]+Users[\\/]+)([^\s"'`()[\]]*)/gu

/** Absolute home paths found in text that are not placeholder examples, as the matched strings (each distinct match in order). */
export function findAbsoluteHomePaths(text) {
  const found = []
  for (const match of text.matchAll(HOME_PATH)) {
    const segment = (match[1].split(/[\\/]/u)[0] ?? '').toLowerCase()
    if (PLACEHOLDER_HOMES.has(segment)) continue
    if (!found.includes(match[0])) found.push(match[0])
  }
  return found
}

/**
 * Problems in every text file under a folder: `path:line` and the first home path found on that line.
 * Binary files (a NUL byte) are skipped; all text files, Markdown included, are scanned.
 */
export function absoluteHomePathProblems(root) {
  const problems = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(path)
        continue
      }
      if (!entry.isFile()) continue
      const bytes = readFileSync(path)
      if (bytes.includes(0)) continue
      const lines = bytes.toString('utf8').split('\n')
      lines.forEach((line, index) => {
        const hits = findAbsoluteHomePaths(line)
        if (hits.length > 0) problems.push(`${relative(root, path)}:${index + 1}: ${hits[0]}`)
      })
    }
  }
  if (statSync(root).isDirectory()) walk(root)
  else problems.push(`${root}: not a directory`)
  return problems.sort()
}
