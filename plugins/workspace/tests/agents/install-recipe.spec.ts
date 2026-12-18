import { describe, expect, it } from 'vitest'
import { assertInstallRecipe, describeInstall, type InstallRecipe } from '../../src/agents/install-recipe.ts'
import { KNOWN_AGENTS } from '../../src/agents/known-agents.ts'

const sha = 'a'.repeat(64)

describe('install recipe validation', () => {
  it.each<InstallRecipe>([
    { kind: 'npm', name: 'opencode-ai' },
    { kind: 'npm', name: '@openai/codex' },
    { kind: 'pip', name: 'aider-chat', entry: 'aider' },
    { kind: 'binary', version: '1.2.3', files: { 'linux-x64': { url: 'https://example.test/agent', sha256: sha } } },
  ])('accepts %j', (recipe) => { expect(() => { assertInstallRecipe(recipe) }).not.toThrow() })

  it.each<[string, InstallRecipe]>([
    ['an npm name with a shell metacharacter', { kind: 'npm', name: 'pkg; rm -rf ~' }],
    ['an npm name that is an option', { kind: 'npm', name: '--global' }],
    ['an npm URL', { kind: 'npm', name: 'https://example.test/x.tgz' }],
    ['a pip name with a path', { kind: 'pip', name: '../evil', entry: 'x' }],
    ['a pip entry with a slash', { kind: 'pip', name: 'aider-chat', entry: 'bin/aider' }],
    ['a binary without a checksum', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'https://example.test/a', sha256: '' } } }],
    ['a binary over plain http', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'http://example.test/a', sha256: sha } } }],
    ['a binary for no platform', { kind: 'binary', version: '1', files: {} }],
    ['a binary for an unknown platform', { kind: 'binary', version: '1', files: { 'plan9-x64': { url: 'https://example.test/a', sha256: sha } } }],
  ])('refuses %s', (_label, recipe) => { expect(() => { assertInstallRecipe(recipe) }).toThrow() })
})

describe('the catalog recipes', () => {
  const withRecipe = KNOWN_AGENTS.filter((agent): agent is typeof agent & { install: InstallRecipe } => 'install' in agent)

  it('are all valid, and the three agents that always had one keep it', () => {
    expect(withRecipe.length).toBeGreaterThanOrEqual(3)
    for (const agent of withRecipe) expect(() => { assertInstallRecipe(agent.install) }, agent.id).not.toThrow()
    expect(withRecipe.map(agent => agent.id)).toEqual(expect.arrayContaining(['claude', 'codex', 'pi']))
  })

  it('link a pip entry script under the name the launcher runs', () => {
    for (const agent of withRecipe) if (agent.install.kind === 'pip') expect(agent.install.entry, agent.id).toBe(agent.command)
  })

  it('name no package twice', () => {
    const names = withRecipe.map(agent => describeInstall(agent.install))
    expect(new Set(names).size).toBe(names.length)
  })

  it('say in one line how to install by hand', () => {
    expect(describeInstall({ kind: 'npm', name: '@openai/codex' })).toBe('npm install -g @openai/codex')
    expect(describeInstall({ kind: 'pip', name: 'aider-chat', entry: 'aider' })).toBe('pip install aider-chat')
  })
})
