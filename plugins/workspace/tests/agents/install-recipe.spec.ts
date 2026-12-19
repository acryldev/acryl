import { describe, expect, it } from 'vitest'
import { assertInstallRecipe, describeInstall, type InstallRecipe } from '../../src/agents/install-recipe.ts'
import { KNOWN_AGENTS } from '../../src/agents/known-agents.ts'

const sha = 'a'.repeat(64)

describe('install recipe validation', () => {
  it.each<InstallRecipe>([
    { kind: 'npm', name: 'opencode-ai' },
    { kind: 'npm', name: '@openai/codex' },
    { kind: 'npm', name: '@moonshot-ai/kimi-code', version: '2.10.1' },
    { kind: 'npm', name: '@oh-my-pi/pi-coding-agent', version: '19.8.4', runtimes: [{ name: 'bun', version: '1.5.0' }] },
    { kind: 'pip', name: 'aider-chat', entry: 'aider' },
    { kind: 'binary', version: '1.2.3', files: { 'linux-x64': { url: 'https://example.test/agent', sha256: sha } } },
    { kind: 'binary', version: '1.2.3', files: { 'linux-x64': { url: 'https://example.test/agent', sha512: 'b'.repeat(128) } } },
    { kind: 'binary', version: '1.2.3', files: { 'linux-x64': { url: 'https://example.test/agent.tar.gz', sha256: sha, archive: { format: 'tar.gz', member: 'bin/agent' } } } },
  ])('accepts %j', (recipe) => { expect(() => { assertInstallRecipe(recipe) }).not.toThrow() })

  it.each<[string, InstallRecipe]>([
    ['an npm name with a shell metacharacter', { kind: 'npm', name: 'pkg; rm -rf ~' }],
    ['an npm name that is an option', { kind: 'npm', name: '--global' }],
    ['an npm URL', { kind: 'npm', name: 'https://example.test/x.tgz' }],
    ['an npm version range', { kind: 'npm', name: 'x', version: '^1.2.3' }],
    ['an npm version tagged latest', { kind: 'npm', name: 'x', version: 'latest' }],
    ['an npm version with shell text', { kind: 'npm', name: 'x', version: '1.2.3; rm -rf ~' }],
    ['an npm runtime with an invalid name', { kind: 'npm', name: 'x', runtimes: [{ name: '../bun', version: '1.5.0' }] }],
    ['an npm runtime range', { kind: 'npm', name: 'x', runtimes: [{ name: 'bun', version: '^1.5.0' }] }],
    ['an empty npm runtime list', { kind: 'npm', name: 'x', runtimes: [] }],
    ['a pip name with a path', { kind: 'pip', name: '../evil', entry: 'x' }],
    ['a pip entry with a slash', { kind: 'pip', name: 'aider-chat', entry: 'bin/aider' }],
    ['a binary without a checksum', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'https://example.test/a', sha256: '' } } }],
    ['a binary with both checksums', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'https://example.test/a', sha256: sha, sha512: 'b'.repeat(128) } } }],
    ['a binary with a short sha512', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'https://example.test/a', sha512: 'abc' } } }],
    ['a binary over plain http', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'http://example.test/a', sha256: sha } } }],
    ['a binary for no platform', { kind: 'binary', version: '1', files: {} }],
    ['a binary for an unknown platform', { kind: 'binary', version: '1', files: { 'plan9-x64': { url: 'https://example.test/a', sha256: sha } } }],
    ['a binary archive of an unknown format', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'https://example.test/a.zip', sha256: sha, archive: { format: 'zip' as 'tar.gz', member: 'a' } } } }],
    ['a binary archive member with ..', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'https://example.test/a.tar.gz', sha256: sha, archive: { format: 'tar.gz', member: '../a' } } } }],
    ['a binary archive member with an absolute path', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'https://example.test/a.tar.gz', sha256: sha, archive: { format: 'tar.gz', member: '/a' } } } }],
    ['a binary archive with an empty member', { kind: 'binary', version: '1', files: { 'linux-x64': { url: 'https://example.test/a.tar.gz', sha256: sha, archive: { format: 'tar.gz', member: '' } } } }],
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
    expect(describeInstall({ kind: 'npm', name: '@moonshot-ai/kimi-code', version: '2.10.1' })).toBe('npm install -g @moonshot-ai/kimi-code@2.10.1')
    expect(describeInstall({ kind: 'npm', name: '@oh-my-pi/pi-coding-agent', version: '19.8.4', runtimes: [{ name: 'bun', version: '1.5.0' }] })).toBe('npm install -g @oh-my-pi/pi-coding-agent@19.8.4 bun@1.5.0')
    expect(describeInstall({ kind: 'pip', name: 'aider-chat', entry: 'aider' })).toBe('pip install aider-chat')
    expect(describeInstall({ kind: 'binary', version: '1.64.0', files: {} })).toBe('download the 1.64.0 release')
  })

  it('pins the slice 6a npm packages and OMP release to exact versions', () => {
    expect(KNOWN_AGENTS.find(agent => agent.id === 'kimi')?.install).toEqual({ kind: 'npm', name: '@moonshot-ai/kimi-code', version: '2.10.1' })
    expect(KNOWN_AGENTS.find(agent => agent.id === 'mimo-code')?.install).toEqual({ kind: 'npm', name: '@mimo-ai/cli', version: '0.1.18' })
    expect(KNOWN_AGENTS.find(agent => agent.id === 'omp')?.install).toEqual({ kind: 'npm', name: '@oh-my-pi/pi-coding-agent', version: '19.8.4', runtimes: [{ name: 'bun', version: '1.5.0' }] })
  })

  it('pins the slice 6b binaries with versions and sha256 from their HTTPS manifests', () => {
    for (const [id, version] of [['kiro', '3.13.0'], ['ante', '0.4.11'], ['devin', '3000.17.20']] as const) {
      const install = KNOWN_AGENTS.find(agent => agent.id === id)?.install
      expect(install, id).toMatchObject({ kind: 'binary', version })
      if (install?.kind !== 'binary') continue
      for (const platform of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64']) {
        expect(install.files[platform]?.url, `${id} ${platform}`).toMatch(/^https:\/\//)
        expect(install.files[platform]?.sha256, `${id} ${platform}`).toMatch(/^[0-9a-f]{64}$/)
        expect(install.files[platform]?.archive, `${id} ${platform}`).toEqual({ format: 'tar.gz', member: expect.any(String) })
      }
    }
    expect(KNOWN_AGENTS.find(agent => agent.id === 'kiro')?.install).toMatchObject({ files: { 'linux-x64': { url: 'https://prod.download.cli.kiro.dev/stable/3.13.0/kirocli-x86_64-linux.tar.gz', archive: { member: 'kirocli/bin/kiro-cli' } } } })
    expect(KNOWN_AGENTS.find(agent => agent.id === 'ante')?.install).toMatchObject({ files: { 'linux-x64': { url: 'https://download.ante.run/releases/v0.4.11/ante-v0.4.11-linux-x86_64-musl.tar.gz', archive: { member: 'ante' } } } })
    expect(KNOWN_AGENTS.find(agent => agent.id === 'devin')?.install).toMatchObject({ files: { 'linux-x64': { url: 'https://static.devin.ai/cli/3000.17.20/devin-3000.17.20-x86_64-unknown-linux.tar.gz', archive: { member: 'bin/devin' } } } })
  })

  it('pins Antigravity with its manifest sha512 and Autohand at an exact npm version', () => {
    const antigravity = KNOWN_AGENTS.find(agent => agent.id === 'antigravity')?.install
    expect(antigravity).toMatchObject({ kind: 'binary', version: '1.6.1' })
    if (antigravity?.kind !== 'binary') return
    for (const platform of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64']) {
      expect(antigravity.files[platform]?.url, platform).toContain('/antigravity-cli/1.6.1-5833254750781440/')
      expect(antigravity.files[platform]?.sha512, platform).toMatch(/^[0-9a-f]{128}$/)
      expect(antigravity.files[platform]?.sha256, platform).toBeUndefined()
      expect(antigravity.files[platform]?.archive, platform).toEqual({ format: 'tar.gz', member: 'antigravity' })
    }
    const autohand = KNOWN_AGENTS.find(agent => agent.id === 'autohand')?.install
    expect(autohand).toMatchObject({ kind: 'binary', version: '0.9.15' })
    if (autohand?.kind === 'binary') {
      for (const platform of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64']) {
        expect(autohand.files[platform]?.url, platform).toContain('/code-cli/releases/download/v0.9.15/')
        expect(autohand.files[platform]?.sha256, platform).toMatch(/^[0-9a-f]{64}$/)
        expect(autohand.files[platform]?.archive, platform).toEqual({ format: 'tar.gz', member: 'autohand' })
      }
    }
  })

  it('gives Goose a pinned release archive with published checksums for all four platforms', () => {
    const goose = KNOWN_AGENTS.find(agent => agent.id === 'goose')
    expect(goose?.install).toBeDefined()
    const install = goose?.install
    expect(install).toMatchObject({ kind: 'binary', version: '1.64.0' })
    if (install?.kind !== 'binary') return
    for (const platform of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64']) {
      expect(install.files[platform], platform).toMatchObject({
        archive: { format: 'tar.gz', member: 'goose' },
      })
      expect(install.files[platform]?.url, platform).toContain('/goose/releases/download/v1.64.0/')
    }
  })
})
