// `node app-install-cli.mjs --home <ACRYL home> [-- <npm arguments>]`, run in the app's folder: installApp (app-install.js) as one command, so
// `acryl` and Control Center run the same install the way they run any command (its output is npm's, plus one `acryl:` line about the Program).
import { installApp, runNpm } from './app-install.js'
import { timed } from './timing.mjs'

const cliStarted = process.hrtime.bigint()

const argv = process.argv.slice(2)
const home = argv[argv.indexOf('--home') + 1]
const dash = argv.indexOf('--')
if (!argv.includes('--home') || home === undefined || home === '--') {
  console.error('usage: node app-install-cli.mjs --home <ACRYL home> [-- <npm arguments>]')
  process.exit(2)
}

const { code } = await installApp({
  folder: process.cwd(), home, npm: runNpm, say: line => console.log(`acryl: ${line}`), ...(dash === -1 ? {} : { npmArgs: argv.slice(dash + 1) }),
  // The escape hatch for a Program whose files may have been touched: hash the whole tree instead of the size/mtime check (spec 001 T101).
  verify: process.env.ACRYL_VERIFY_PROGRAM === '1',
})
timed('app-install', cliStarted)
process.exitCode = code
