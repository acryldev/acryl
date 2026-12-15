/** The WebBoxes.ai links both Control Center faces open: one builder, tested here and used by the window and the terminal. */
import { describe, expect, it } from 'vitest'
import { webboxesBoxesUrl, webboxesDeployBlendUrl, webboxesDeployUrl } from '../src/webboxes.ts'

describe('WebBoxes.ai deploy links', () => {
  it('fills the New WebBox form with an app on GitHub, the same URL the terminal Control Center opens', () => {
    expect(webboxesDeployUrl('https://github.com/ana/shop', 'Shop 2')).toBe('https://webboxes.ai/dashboard/webboxes?github=https%3A%2F%2Fgithub.com%2Fana%2Fshop&name=shop-2')
    expect(webboxesDeployUrl('https://github.com/ana/shop', 'x'.repeat(60))).toMatch(/name=x{40}$/u)
  })

  it('opens the boxes page filtered to the repository behind an app, and the plain boxes page when it is not a GitHub address', () => {
    expect(webboxesBoxesUrl('https://github.com/ana/shop')).toBe('https://webboxes.ai/dashboard/webboxes?repo=ana%2Fshop')
    expect(webboxesBoxesUrl('https://github.com/ana/shop.git')).toBe('https://webboxes.ai/dashboard/webboxes?repo=ana%2Fshop')
    expect(webboxesBoxesUrl('https://example.test/not-github')).toBe('https://webboxes.ai/dashboard/webboxes')
  })

  it('fills a store Blend by its id, and deploys a community Blend from its GitHub repository', () => {
    expect(webboxesDeployBlendUrl({ id: 'acrylblends.notes-desktop' })).toBe('https://webboxes.ai/dashboard/webboxes?blend=acrylblends.notes-desktop&name=notes-desktop')
    expect(webboxesDeployBlendUrl({ id: 'ana.thing', source: 'github:ana/thing#v0.2.0' })).toBe('https://webboxes.ai/dashboard/webboxes?github=https%3A%2F%2Fgithub.com%2Fana%2Fthing&name=thing')
  })
})
