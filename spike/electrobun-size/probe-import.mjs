// Import a few of the frame host's rows the way the loader does, and print each error in full (Bun spike).
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const program = process.argv[2]
const require = createRequire(join(program, 'package.json'))
for (const name of process.argv.slice(3)) {
  try {
    const target = name.startsWith('/') ? pathToFileURL(name).href : pathToFileURL(require.resolve(name)).href
    await import(target)
    console.log(`ok ${name}`)
  } catch (error) {
    console.log(`FAIL ${name}: ${error?.stack ?? error}`.slice(0, 1500))
  }
}
