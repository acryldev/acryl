/**
 * The terminal layer of `@acryldev/workspace/ui`: the live terminal sessions, the PTY stream URL and xterm's stylesheet as text. This entry carries
 * xterm and its addons; a root owner loads it only when a terminal tab is shown.
 */

import xtermCss from 'virtual:xterm-css'

export { TerminalRegistry, TerminalSession, type TerminalAppearance, type TerminalSessionSnapshot, type TerminalStatus } from './terminal/terminal-session.ts'
export { browserStreamUrl } from './terminal/pty-stream.ts'

/** xterm's own stylesheet; the importer injects it once, beside the `.xterm` rules a terminal needs. */
export const XTERM_CSS: string = xtermCss
