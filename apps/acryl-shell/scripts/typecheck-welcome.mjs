// Type-check ACRYL's Welcome window sources (welcome/) against the pinned DeepSeek checkout's own client settings and installed packages.
//
//   node apps/acryl-shell/scripts/typecheck-welcome.mjs
//
// The sources live outside DeepSeek's workspace, where React and the UI packages are not installed, so they are checked from a scratch copy whose
// `node_modules` is the pinned desktop package's. Only diagnostics in these files are reported (the checkout's own sources are not ours to judge).
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const desktop = resolve(here, '../../../deepseek-harness/apps/desktop')
const scratch = mkdtempSync(join(tmpdir(), 'acryl-welcome-types-'))
try {
  cpSync(resolve(here, '../welcome'), join(scratch, 'welcome'), { recursive: true, filter: source => !source.endsWith('.css') && !source.endsWith('.json') })
  symlinkSync(join(desktop, 'node_modules'), join(scratch, 'node_modules'))
  writeFileSync(join(scratch, 'tsconfig.json'), JSON.stringify({
    extends: join(desktop, 'tsconfig.client.json'),
    compilerOptions: {
      noEmit: true, rootDir: '/', composite: false, incremental: false, tsBuildInfoFile: null, ignoreDeprecations: '6.0', allowImportingTsExtensions: true,
      paths: { 'dsh-desktop-welcome-api': [join(desktop, 'src/welcome-api.ts')] },
    },
    include: [join(scratch, 'welcome/*.ts'), join(scratch, 'welcome/*.tsx'), join(desktop, 'src/client/styles.d.ts')],
    references: [],
  }))
  const result = spawnSync(process.execPath, [join(desktop, 'node_modules/typescript/bin/tsc'), '-p', join(scratch, 'tsconfig.json')], { cwd: desktop, encoding: 'utf8' })
  // tsc prints paths relative to the checkout (`../../..welcome/x.ts(1,2): error ...`); ours are the ones in the scratch `welcome` folder.
  const ours = `${result.stdout}${result.stderr}`.split('\n').filter(line => /(^|[./])welcome\/[A-Za-z]+\.tsx?\(\d+,\d+\)/u.test(line))
  if (ours.length > 0) {
    process.stderr.write(`${ours.map(line => line.replace(/^.*?welcome\//u, 'welcome/')).join('\n')}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write('typecheck-welcome: ok\n')
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
