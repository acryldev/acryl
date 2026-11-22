// Can a preload give Bun's node:module a registerHooks that a later `import { registerHooks } from 'node:module'` sees?
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const mod = require('node:module')
mod.registerHooks = () => ({ deregister() {} })
const later = await import('./probe-bun-shim-user.mjs')
console.log('named import sees shim:', later.ok)
