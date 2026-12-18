/** The `acryl://blend/<registry id>` link parser (T111): only the exact shape is accepted, and every refusal is a plain sentence. */
import { describe, expect, it } from 'vitest'
import { LINK_NOT_A_BLEND, parseBlendLink, REGISTRY_UNREADABLE_PROBLEM, unknownBlendProblem } from '../src/link.ts'

describe('the Blend link', () => {
  it('accepts only acryl://blend/<registry id>', () => {
    expect(parseBlendLink('acryl://blend/acrylblends.notes')).toEqual({ ok: true, id: 'acrylblends.notes' })
    expect(parseBlendLink('acryl://blend/acrylblends.dental-clinic')).toEqual({ ok: true, id: 'acrylblends.dental-clinic' })
    expect(parseBlendLink('acryl://blend/inboxxobni.team-notes')).toEqual({ ok: true, id: 'inboxxobni.team-notes' })
    expect(parseBlendLink('acryl://blend/a')).toEqual({ ok: true, id: 'a' })
    expect(parseBlendLink(`acryl://blend/${'a'.repeat(128)}`)).toEqual({ ok: true, id: 'a'.repeat(128) })
  })

  it('refuses every other form, in one sentence that does not echo the link', () => {
    const bad = [
      '',
      'not a url',
      'http://blend/acrylblends.notes',
      'https://acrylblends.notes',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'acryl://new?blend=acrylblends.notes',
      'acryl://blend',
      'acryl://blend/',
      'acryl://blend/acrylblends.notes/extra',
      'acryl://blend/acrylblends.notes?x=1',
      'acryl://blend/acrylblends.notes#frag',
      'acryl://user@blend/acrylblends.notes',
      'acryl://blend:80/acrylblends.notes',
      'acryl://blend/acrylblends%2Enotes',
      'acryl://blend/..',
      'acryl://blend/Acrylblends.notes',
      'acryl://blend/-leading-dash',
      'ACRYL://blend/acrylblends.notes',
      `acryl://blend/${'a'.repeat(129)}`,
      `acryl://blend/${'a'.repeat(600)}`,
      '  acryl://blend/acrylblends.notes',
      'acryl://blend/acrylblends.notes ',
      'github:owner/repo#v1.0.0',
    ]
    for (const raw of bad) {
      const parsed = parseBlendLink(raw)
      expect(parsed, raw).toEqual({ ok: false, problem: LINK_NOT_A_BLEND })
      expect(parsed.ok ? '' : parsed.problem).not.toContain('acrylblends.notes')
    }
    for (const other of [undefined, null, 7, {}, ['acryl://blend/acrylblends.notes']]) {
      expect(parseBlendLink(other)).toEqual({ ok: false, problem: LINK_NOT_A_BLEND })
    }
  })

  it('names the registry and the unknown id, and says nothing was installed', () => {
    expect(unknownBlendProblem('acrylblends.nope')).toBe('That link names a Blend that is not in the registry: acrylblends.nope. Nothing was installed.')
    expect(REGISTRY_UNREADABLE_PROBLEM).toMatch(/Nothing was installed\.$/u)
  })
})
