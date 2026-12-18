import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgentActivationPort } from '../../src/agents/activation.ts'
import { WorkspacePtyRegistry, type WorkspacePtyProcess, type WorkspacePtySpawn } from '../../src/pty/service.ts'

const fakeProcess = (): WorkspacePtyProcess => ({
  onData: () => ({ dispose() {} }),
  onExit: () => ({ dispose() {} }),
  write() {},
  resize() {},
  kill() {},
}) as unknown as WorkspacePtyProcess

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('WorkspacePtyRegistry activation', () => {
  it('passes each agent launch through the activation provider and adds its args and env', async () => {
    const root = mkdtempSync(join(tmpdir(), 'acryl-pty-activation-'))
    roots.push(root)
    const calls: Array<{ agentId: string; cwd: string }> = []
    const spawned: Array<{ args: readonly string[]; env: NodeJS.ProcessEnv }> = []
    const activation: AgentActivationPort = {
      async activate(agentId, cwd) {
        calls.push({ agentId, cwd })
        return { args: ['--mcp-config', '/private/claude.json'], env: { ACRYL_MCP_TOKEN: 'secret' } }
      },
    }
    const spawn: WorkspacePtySpawn = (_file, args, options) => {
      spawned.push({ args, env: options.env })
      return fakeProcess()
    }
    const registry = new WorkspacePtyRegistry({
      spawn,
      agents: { resolve: () => ({ command: '/bin/sh', args: ['-c'] }) },
      activation,
      cwd: root,
      platform: 'darwin',
      env: { SHELL: '/bin/sh', PATH: '/usr/bin:/bin' },
      createId: () => 'pty_test',
    })
    await registry.start('claude', root)
    await registry.start('shell', root)
    expect(calls).toEqual([{ agentId: 'claude', cwd: root }])
    expect(spawned[0]).toMatchObject({ args: ['--mcp-config', '/private/claude.json', '-c'] })
    expect(spawned[0]?.env.ACRYL_MCP_TOKEN).toBe('secret')
    expect(spawned[1]?.args).toEqual([])
    expect(spawned[1]?.env.ACRYL_MCP_TOKEN).toBeUndefined()
    await registry.disposeAll()
  })
})
