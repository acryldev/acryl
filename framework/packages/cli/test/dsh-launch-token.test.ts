/**
 * The frame's token auth is a deliberate seam on a pinned DSH dependency: the launcher registers a credential provider with DSH's connection
 * authentication registry, and DSH's connection admits the owner Peer through its `webserver/authorize` bail listener. This guard reads the installed
 * package and fails loudly when a DSH bump moves that contract (the registry service name, its register/authenticate methods, the authorize listener,
 * the `connection.authentication` lookup in the connection constructor, or `createPeer`). The launcher's own token/cookie/rotation behavior is guarded
 * in frame-url.test.ts and the framework's frame boots.
 */
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, it } from 'vitest'

const framework = resolve(import.meta.dirname, '..', '..', '..')
/** The workspace root: the framework's own folder when it is a repository by itself, the folder above it inside ACRYL's monorepo (spec 051). */
const root =
  [framework, resolve(framework, '..')].find((dir) =>
    existsSync(join(dir, 'node_modules', '.pnpm')),
  ) ?? framework

/** The installed `@deepseek-ai/dsh-client-connection` folder, from the workspace's pnpm store. */
function connectionPackage(): string {
  const store = join(root, 'node_modules', '.pnpm')
  if (!existsSync(store))
    throw new Error(`no pnpm store at ${store}; the workspace is not installed`)
  const entry = readdirSync(store).find((name) =>
    name.startsWith('@deepseek-ai+dsh-client-connection@'),
  )
  if (entry === undefined)
    throw new Error(
      'the pinned @deepseek-ai/dsh-client-connection is not installed; the frame token seam cannot be checked',
    )
  return join(store, entry, 'node_modules', '@deepseek-ai', 'dsh-client-connection')
}

describe("DSH's connection authentication seam", () => {
  it('keeps the registry and authorization listener the launcher registers a frame token provider with', () => {
    const folder = connectionPackage()
    const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as {
      version?: string
    }
    const source = readFileSync(join(folder, 'lib', 'index.js'), 'utf8')
    const version = String(manifest.version)
    assert.match(
      source,
      /super\(ctx, "connection\.authentication"\);/u,
      `dsh-client-connection ${version} no longer provides the connection.authentication registry`,
    )
    assert.match(
      source,
      /register\(provider\) \{/u,
      `dsh-client-connection ${version} no longer registers authentication providers`,
    )
    assert.match(
      source,
      /authenticate\(request\) \{/u,
      `dsh-client-connection ${version} no longer authenticates requests`,
    )
    assert.match(
      source,
      /this\.authentication = ctx\["connection\.authentication"\];/u,
      `dsh-client-connection ${version} no longer reads connection.authentication in its constructor`,
    )
    assert.match(
      source,
      /ctx\.on\("webserver\/authorize", \(request, policy\) => \{/u,
      `dsh-client-connection ${version} no longer authorizes routes through webserver/authorize`,
    )
    assert.match(
      source,
      /const admission = this\.authentication\.authenticate\(facts\);/u,
      `dsh-client-connection ${version} no longer asks the authentication registry`,
    )
    assert.match(
      source,
      /createPeer\(options\) \{/u,
      `dsh-client-connection ${version} no longer creates owner Peers for the frame provider`,
    )
  })
})
