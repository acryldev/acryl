/** Share live: every template of ours with Share live, and every template that spends a model key declares it on its route. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TEMPLATES, templateDir } from '../src/templates'

function filesIn(dir: string): string[] {
  if (!existsSync(dir)) return []
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) files.push(...filesIn(path))
    else if (/\.(?:ts|tsx)$/u.test(entry)) files.push(path)
  }
  return files
}

/** The routes a template's own source registers on `router.route` with a declared risk. */
function declaredRisks(
  template: string,
): Array<{ readonly method: string; readonly path: string; readonly risk: string }> {
  const dir = templateDir(template as (typeof TEMPLATES)[number])
  const text = [...filesIn(join(dir, 'src')), ...filesIn(join(dir, 'plugins'))]
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n')
  const found: Array<{ readonly method: string; readonly path: string; readonly risk: string }> = []
  for (const match of text.matchAll(/sharedRisk:\s*\[([\s\S]*?)\]/gu)) {
    for (const entry of (match[1] ?? '').matchAll(
      /method:\s*'([A-Z]+)'\s*,\s*path:\s*'([^']+)'\s*,\s*risk:\s*'(key|owner)'/gu,
    )) {
      found.push({ method: entry[1] as string, path: entry[2] as string, risk: entry[3] as string })
    }
  }
  return found
}

describe('Share live in the templates', () => {
  it('every template mounts the share-live plugin row, registers it and copies it', () => {
    for (const template of TEMPLATES) {
      const dir = templateDir(template)
      const manifest = readFileSync(join(dir, 'blend.yaml'), 'utf8')
      expect(manifest, template).toMatch(/- id: share-live\n\s+name: share-live/u)
      const app = readFileSync(join(dir, 'src', 'app.ts'), 'utf8')
      expect(app, template).toContain("'share-live': shareLive")
      const listed = JSON.parse(readFileSync(join(dir, 'template.json'), 'utf8')) as {
        plugins: string[]
      }
      expect(listed.plugins, template).toContain('share-live')
    }
  })

  it('every template that spends a model key declares it on the route that does, and the chat app declares POST /api/chat', () => {
    const spending: string[] = []
    for (const template of TEMPLATES) {
      const dir = templateDir(template)
      const text = [...filesIn(join(dir, 'src')), ...filesIn(join(dir, 'plugins'))]
        .map((file) => readFileSync(file, 'utf8'))
        .join('\n')
      const spends = /process\.env\.[A-Z0-9_]*(?:API_KEY|MODEL_KEY)/u.test(text)
      const declared = declaredRisks(template)
      for (const entry of declared) {
        const route = new RegExp(
          `\\.${entry.method.toLowerCase()}\\('${entry.path.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}'`,
          'u',
        )
        expect(text, `${template} declares ${entry.method} ${entry.path}`).toMatch(route)
      }
      if (spends) {
        spending.push(template)
        expect(
          declared.some((entry) => entry.risk === 'key'),
          `${template} spends a model key and must declare it`,
        ).toBe(true)
      }
      if (declared.some((entry) => entry.risk === 'key') && !spends) {
        throw new Error(`${template} declares a key route but no model key use was found`)
      }
    }
    expect(spending).toEqual(['chat'])
    expect(declaredRisks('chat')).toEqual([{ method: 'POST', path: '/api/chat', risk: 'key' }])
  })
})
