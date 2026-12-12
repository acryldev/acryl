import { describe, expect, it } from 'vitest'
import { createWorkspacePtyApi } from '../../src/client/terminal/pty-api.ts'

const answer = (body: string, status: number) => async () => new Response(body, { status })

describe('workspace PTY client answers', () => {
  it('turns a web page (a proxy while the server sleeps) into a plain error, not a JSON parse error', async () => {
    const api = createWorkspacePtyApi(answer('<!doctype html><html></html>', 200))
    await expect(api.start('codex')).rejects.toThrow("the app's server did not answer (HTTP 200); it may be asleep or restarting")
  })

  it("shows a JSON refusal's message", async () => {
    const body = JSON.stringify({ error: 503, code: 'box_asleep', message: 'The box is waking up; try again in a few seconds.' })
    const api = createWorkspacePtyApi(answer(body, 503))
    await expect(api.start('codex')).rejects.toThrow('The box is waking up; try again in a few seconds.')
  })
})
