// The four places where DeepSeek's shell hands over to ACRYL's sign-in (src/welcome-bridge.mjs), applied to the staged *copy* of its built files.
//
// Each hook is an exact anchor in DeepSeek's output and what follows it. A hook that finds its anchor zero times or more than once fails the build, so
// an upstream change cannot silently leave the Welcome window without them. The hooks reach the bridge through `globalThis.__acrylWelcome` (installed
// by the launcher), and every one is a no-op when it is absent.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SHELL_HOOKS = [
  {
    // The Welcome backend has authenticated against the Host: give the bridge the same authenticated client.
    file: 'lib/main.js',
    anchor: 'if (!authenticated.ok) throw new Error("desktop welcome: Web authentication failed");',
    after: 'globalThis.__acrylWelcome?.connect(origin, send);',
  },
  {
    // Whether the Welcome window is needed: a provider signed into through ACRYL's sign-in counts as much as a DeepSeek key.
    file: 'lib/main.js',
    anchor: 'hasApiKey: Object.values(states).some((value) => record$2(value) && value.configured === true),',
    to: 'hasApiKey: Object.values(states).some((value) => record$2(value) && value.configured === true) || await globalThis.__acrylWelcome?.signedIn() === true,',
  },
  {
    // The Welcome window opened: serve its sign-in calls from that window only, and stop when it closes.
    file: 'lib/main.js',
    anchor: 'window.once("closed", disposeHandlers);',
    before: 'const detachAcryl = globalThis.__acrylWelcome?.attach({ ipcMain, assertSender });\n\tif (detachAcryl !== void 0) window.once("closed", detachAcryl);',
  },
  {
    // The window's preload: the one function it gets for ACRYL's sign-in.
    file: 'lib/preload-welcome.cjs',
    anchor: 'skip: () => electron.ipcRenderer.invoke(WELCOME_IPC.skip)',
    to: 'skip: () => electron.ipcRenderer.invoke(WELCOME_IPC.skip),\n\tacrylCall: (method, payload) => electron.ipcRenderer.invoke("acryl-welcome:call", method, payload)',
  },
]

function rewrite(hook) {
  if (hook.to !== undefined) return hook.to
  if (hook.after !== undefined) return `${hook.anchor}\n\t${hook.after}`
  return `${hook.before}\n\t${hook.anchor}`
}

/** Apply every hook to the staged shell copy (`<destination>/lib/...`). Fails if an anchor is not found exactly once. */
export function applyShellHooks(destination) {
  const texts = new Map()
  for (const hook of SHELL_HOOKS) {
    const path = join(destination, hook.file)
    const text = texts.get(path) ?? readFileSync(path, 'utf8')
    const count = text.split(hook.anchor).length - 1
    if (count !== 1) throw new Error(`shell hooks: ${hook.file} contains ${String(count)} times (expected once): ${hook.anchor}`)
    texts.set(path, text.replace(hook.anchor, () => rewrite(hook)))
  }
  for (const [path, text] of texts) writeFileSync(path, text)
}
