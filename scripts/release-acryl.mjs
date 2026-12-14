#!/usr/bin/env node
/**
 * Release the `acryl` command: npm and this repository's GitHub release always carry the same version, made in one run.
 *
 *   node scripts/release-acryl.mjs --notes <file.md> [--go]
 *   node scripts/release-acryl.mjs --check          (only compares npm `latest` with the GitHub Latest release)
 *
 * The version is distribution/acryl-npm-launcher/package.json's. npm publishing goes through GitHub Actions with npm trusted publishing, no token on
 * this machine: pushing the tag pkg/distribution/acryl-npm-launcher/v<version> starts .github/workflows/npm-publish.yml, and the owner approves the
 * npm-release environment before its publish job runs. In order, stopping at the first failure:
 *   1. the tree is clean, HEAD is on origin/main, and neither npm nor GitHub has this version yet;
 *   2. the selector is packed (scripts/pack-npm-selector.mjs);
 *   3. --go only from here: the tag pkg/distribution/acryl-npm-launcher/v<version> at HEAD is pushed;
 *   4. the npm-publish.yml run for that tag and commit is found and watched until it succeeds;
 *   5. it waits until npm shows acryl@<version>, then fetches npm's published tarball;
 *   6. the tag acryl-v<version> at HEAD is pushed;
 *   7. the GitHub release acryl-v<version> is made Latest, with that tarball and the notes;
 *   8. npm `latest` and the GitHub Latest release are compared: the run fails when they differ;
 *   9. the Homebrew formula (acryldev/homebrew-tap, Formula/acryl.rb) is pointed at the new npm tarball (its sha256), so `brew install acryldev/tap/acryl` follows.
 * Without --go it stops after step 2 and says what it would do. Pragmatic Programmer: one command, nothing done by hand.
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = 'acryldev/acryl'
const SELECTOR = 'distribution/acryl-npm-launcher'
const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const value = (name) => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1] }
const win = process.platform === 'win32'
const run = (cmd, argv, options = {}) => execFileSync(win && (cmd === 'npm' || cmd === 'gh') ? `${cmd}.cmd` : cmd, argv, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options })?.trim() ?? ''   // null when the output goes to the terminal (npm publish, gh release)
const tryRun = (cmd, argv) => { try { return run(cmd, argv) } catch { return undefined } }
const stop = (message) => { console.error(`release-acryl: STOP - ${message}`); process.exit(1) }
const pause = (ms) => execFileSync(process.execPath, ['-e', `setTimeout(() => {}, ${String(ms)})`])

/** npm `latest` and the GitHub Latest release, as versions. */
export function versionsAgree(npmLatest, githubLatestTag) {
  return typeof npmLatest === 'string' && githubLatestTag === `acryl-v${npmLatest}`
}

/** The tag whose push makes npm-publish.yml publish the selector: pkg/<folder>/v<version>. */
export function pkgTagFor(version) {
  return `pkg/${SELECTOR}/v${version}`
}

/** The id of the npm-publish.yml run for this tag among the runs on the commit; undefined when no such run started. */
export function publishRunId(runs, tag) {
  return runs.find((row) => row.headBranch === tag)?.databaseId
}

const TAP = 'acryldev/homebrew-tap'
const FORMULA = 'Formula/acryl.rb'

/** The formula's text pointed at acryl@<version>'s npm tarball with that sha256; everything else is kept. */
export function formulaFor(text, version, sha256) {
  const next = text
    .replace(/^  url "[^"]*"$/m, `  url "https://registry.npmjs.org/acryl/-/acryl-${version}.tgz"`)
    .replace(/^  sha256 "[0-9a-f]*"$/m, `  sha256 "${sha256}"`)
  if (!next.includes(`acryl-${version}.tgz`) || !next.includes(sha256)) throw new Error('the formula has no url or sha256 line to update')
  return next
}

/** 9. Point the tap's formula at the published tarball (the same bytes npm serves), through the GitHub contents API. */
function updateFormula(version, tarballPath) {
  const sha256 = createHash('sha256').update(readFileSync(tarballPath)).digest('hex')
  const current = JSON.parse(run('gh', ['api', `repos/${TAP}/contents/${FORMULA}`]))
  const text = formulaFor(Buffer.from(current.content, 'base64').toString('utf8'), version, sha256)
  run('gh', ['api', '-X', 'PUT', `repos/${TAP}/contents/${FORMULA}`, '-f', `message=acryl ${version}`, '-f', `content=${Buffer.from(text).toString('base64')}`, '-f', `sha=${current.sha}`])
  console.log(`9. ${TAP}: ${FORMULA} is acryl ${version}`)
}

function compare() {
  const npmLatest = tryRun('npm', ['view', 'acryl', 'dist-tags.latest'])
  const githubLatest = tryRun('gh', ['release', 'view', '--repo', REPO, '--json', 'tagName', '-q', '.tagName'])
  const ok = versionsAgree(npmLatest, githubLatest)
  console.log(`npm latest acryl@${npmLatest ?? '?'}, GitHub Latest ${githubLatest ?? '?'}: ${ok ? 'the same' : 'DIFFERENT'}`)
  return ok
}

function main() {
  if (flag('--check')) process.exit(compare() ? 0 : 1)

  const version = JSON.parse(readFileSync(join(root, SELECTOR, 'package.json'), 'utf8')).version
  const tag = `acryl-v${version}`
  const pkgTag = pkgTagFor(version)
  const notes = value('--notes')
  if (notes === undefined || !existsSync(notes)) stop('--notes <file.md> is required: what this release changes, in plain words')

  // 1. Where we stand.
  if (run('git', ['status', '--porcelain']) !== '') stop('the working tree is not clean')
  run('git', ['fetch', '--quiet', 'origin', 'main', '--tags'])
  const head = run('git', ['rev-parse', 'HEAD'])
  if (tryRun('git', ['merge-base', '--is-ancestor', head, 'origin/main']) === undefined) stop('HEAD is not on origin/main: push it first')
  if (tryRun('npm', ['view', `acryl@${version}`, 'version']) === version) stop(`acryl@${version} is already on npm: raise the version in ${SELECTOR}/package.json`)
  for (const existing of [pkgTag, tag]) {
    if (tryRun('git', ['rev-parse', '--verify', '--quiet', `refs/tags/${existing}`]) !== undefined) stop(`the tag ${existing} already exists`)
  }
  console.log(`1. acryl ${version} from ${head.slice(0, 8)} (on origin/main), not on npm, no tag ${pkgTag} or ${tag}`)

  // 2. Pack locally: the dry run's proof that the selector bundles; with --go the tarball npm publishes is packed by the workflow.
  const out = mkdtempSync(join(tmpdir(), 'acryl-release-'))
  run('node', ['scripts/pack-npm-selector.mjs', out], { stdio: ['ignore', 'pipe', 'inherit'] })
  const tarball = readdirSync(out).find(name => name === `acryl-${version}.tgz`)
  if (tarball === undefined) stop(`the pack made no acryl-${version}.tgz in ${out}`)
  console.log(`2. packed ${join(out, tarball)}`)

  if (!flag('--go')) {
    console.log(`(dry run) with --go: push tag ${pkgTag} at ${head.slice(0, 8)}; find the npm-publish.yml run for that tag and commit and watch it until it succeeds (the owner approves the npm-release environment; nothing publishes without that); wait until npm shows acryl@${version} and fetch its published tarball; push tag ${tag}; make GitHub release ${tag} Latest with the tarball and the notes; compare npm and GitHub; point the Homebrew formula at the tarball`)
    process.exit(0)
  }

  // 3. Push the tag npm-publish.yml publishes the selector on (lightweight, as blends-v<version>; the run's head commit is then HEAD itself).
  run('git', ['tag', pkgTag, head])
  run('git', ['push', 'origin', `refs/tags/${pkgTag}`])
  console.log(`3. tag ${pkgTag} pushed: npm-publish.yml packs and publishes acryl@${version} through npm trusted publishing`)

  // 4. Its npm-publish.yml run (a tag push starts it within a few seconds). gh run watch waits while the npm-release environment awaits approval.
  let runId
  for (let attempt = 1; attempt <= 20 && runId === undefined; attempt++) {
    const listed = tryRun('gh', ['run', 'list', '--repo', REPO, '--workflow', 'npm-publish.yml', '--event', 'push', '--commit', head, '--limit', '30', '--json', 'databaseId,headBranch'])
    let runs = []
    try { runs = listed === undefined ? [] : JSON.parse(listed) } catch { runs = [] }
    runId = Array.isArray(runs) ? publishRunId(runs, pkgTag) : undefined
    if (runId === undefined) pause(15000)
  }
  if (runId === undefined) stop(`no npm-publish.yml run started for ${pkgTag} within five minutes: look at https://github.com/${REPO}/actions`)
  console.log(`4. npm-publish.yml run ${String(runId)}: https://github.com/${REPO}/actions/runs/${String(runId)} - approve its publish job (environment npm-release) when the checks pass`)
  try {
    run('gh', ['run', 'watch', '--repo', REPO, String(runId), '--interval', '30', '--exit-status'], { stdio: ['ignore', 'inherit', 'inherit'] })
  } catch {
    stop(`npm-publish.yml run ${String(runId)} did not succeed: gh run view --repo ${REPO} ${String(runId)} --log-failed`)
  }
  console.log(`4. npm-publish.yml run ${String(runId)} succeeded`)

  // 5. npm's listing can lag behind the publish; the GitHub asset and the Homebrew sha256 are then npm's own published bytes, not a local repack.
  let shown = false
  for (let attempt = 1; attempt <= 60 && !shown; attempt++) {
    shown = tryRun('npm', ['view', `acryl@${version}`, 'version']) === version
    if (!shown) pause(10000)
  }
  if (!shown) stop(`npm does not show acryl@${version} after ten minutes: look at the run and the registry before anything else`)
  const publishedDir = mkdtempSync(join(tmpdir(), 'acryl-published-'))
  run('npm', ['pack', `acryl@${version}`, '--pack-destination', publishedDir, '--silent'])
  const published = readdirSync(publishedDir).find(name => name === `acryl-${version}.tgz`)
  if (published === undefined) stop(`npm pack acryl@${version} made no acryl-${version}.tgz in ${publishedDir}`)
  const publishedTarball = join(publishedDir, published)
  console.log(`5. npm shows acryl@${version}; its tarball is ${publishedTarball}`)

  // 6. Tag.
  run('git', ['tag', '-a', tag, head, '-m', `acryl ${version}`])
  run('git', ['push', 'origin', `refs/tags/${tag}`])
  console.log(`6. tag ${tag} pushed`)

  // 7. GitHub release.
  run('gh', ['release', 'create', tag, publishedTarball, '--repo', REPO, '--verify-tag', '--latest', '--title', `ACRYL ${version}`, '--notes-file', notes], { stdio: ['ignore', 'inherit', 'inherit'] })
  console.log(`7. GitHub release ${tag} is Latest`)

  // 8. The same on both (npm's listing took over two minutes for 0.3.7, so it waits up to ten), then the Homebrew formula.
  for (let attempt = 1; attempt <= 60; attempt++) {
    if (compare()) { updateFormula(version, publishedTarball); process.exit(0) }
    pause(10000)
  }
  stop('npm latest and the GitHub Latest release still differ after ten minutes: look at both before anything else')
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
