import { describe, expect, test } from 'vitest'
import * as api from '../src/index.ts'

describe('the app-facing session-move exports', () => {
  test('constants, token helpers, preflight, size limit, project send and key question text are all exported', () => {
    expect(api.DEFAULT_BASE).toBe('https://webboxes.ai')
    expect(api.TOKEN_URL).toBe('webboxes.ai, your account Settings, Access tokens')
    expect(api.DEFAULT_BOX_MODEL).toBe('deepseek/deepseek-flash')
    expect(api.DEFAULT_BACK_MODEL).toBe('deepseek-official/deepseek-v4-flash')
    expect(api.MAX_SESSION_BYTES).toBe(50 * 1024 * 1024)
    expect(api.CONTINUE_TEXT).toContain('moved to a box')
    for (const fn of [
      api.readWebBoxesToken,
      api.saveWebBoxesToken,
      api.webBoxesTokenFile,
      api.readBase,
      api.redactToken,
      api.inspectMoveToBox,
      api.preflightBoxSend,
      api.prepareMoveToBox,
      api.sessionWithinLimit,
      api.sendWorkspaceForMove,
      api.threadProblem,
      api.keyRemovalText,
    ]) expect(typeof fn).toBe('function')
    expect(api.KEY_REMOVAL_PROMPT).toBe('Send the copy without them? [y/N] ')
    expect(new api.WebBoxesConfigError('x')).toBeInstanceOf(Error)
  })
})
