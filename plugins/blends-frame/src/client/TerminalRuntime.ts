/**
 * The terminal layer loaded on demand: xterm, its addons and stylesheet, and the session registry. Kept in its own module so the first page does
 * not download xterm until a terminal or PTY tab is shown.
 */

import { TerminalRegistry, XTERM_CSS, browserStreamUrl } from '@acryldev/workspace/ui/terminal'

export interface TerminalRuntime {
  readonly terminals: TerminalRegistry
  dispose(): void
}

/** The mockup's terminal: `.term { background: #0a0a0b; color: #cfcfd4; font-size: 12px }`. */
const TERMINAL_APPEARANCE = { background: '#0a0a0b', foreground: '#cfcfd4', fontSize: 12 }

const XTERM_STYLE_ID = 'acryl-blends-frame-xterm'

/** xterm's own stylesheet, once per page. @returns disposer, for the runtime's disposal. */
function installXtermStyles(): () => void {
  if (document.getElementById(XTERM_STYLE_ID) !== null) return () => {}
  const style = document.createElement('style')
  style.id = XTERM_STYLE_ID
  style.textContent = XTERM_CSS
  ;(document.head ?? document.documentElement).appendChild(style)
  return () => { style.remove() }
}

/** @param watching - whether this page's person only watches the box: their terminals follow the read-only stream. */
export function createTerminalRuntime(watching: () => boolean): TerminalRuntime {
  const removeStyles = installXtermStyles()
  const terminals = new TerminalRegistry({
    appearance: TERMINAL_APPEARANCE,
    urlFor: (id, cursor) => browserStreamUrl(id, cursor, watching()),
  })
  return {
    terminals,
    dispose() {
      terminals.disposeAll()
      removeStyles()
    },
  }
}
