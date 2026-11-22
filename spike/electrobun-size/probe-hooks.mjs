// Does this runtime have node:module registerHooks (the ACRYL host's loader hooks)?
import * as m from 'node:module'
console.log('registerHooks', typeof m.registerHooks, 'register', typeof m.register, 'stripTypeScriptTypes', typeof m.stripTypeScriptTypes)
try {
  m.registerHooks({
    resolve(s, c, n) {
      if (s === 'virtual:x') return { url: 'data:text/javascript,export default 42', shortCircuit: true }
      return n(s, c)
    },
  })
  const x = await import('virtual:x')
  console.log('hook works', x.default)
} catch (e) {
  console.log('hook fail', e.message)
}
