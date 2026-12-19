// @vitest-environment jsdom

/** Settings > Plugins: the Graph tab loads its chunk on demand and says what happened when that chunk cannot be loaded. */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/client/GraphView.tsx', () => ({
  GraphView(): never {
    throw new Error('the graph chunk could not be loaded')
  },
}))

import { PluginsSection } from '../src/client/PluginsSection.tsx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('PluginsSection graph chunk', () => {
  it('shows the rejected-chunk message instead of a blank Graph tab', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(
      <PluginsSection
        loadPlugins={async () => []}
        graph={{ api: {}, openSource: () => undefined } as never}
        registry={{} as never}
      />,
    )
    fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('The plugin graph could not be loaded. Reload the page to try again.')
    })
    expect(consoleError).toHaveBeenCalled()
  })
})
