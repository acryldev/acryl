// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppView, ShareLiveView, StateResponse } from '../../src/contract.ts'
import type { LauncherApi } from '../../src/client/api.ts'
import { LauncherScreen } from '../../src/client/Screen.tsx'
import { LauncherVisibility } from '../../src/client/store.ts'

afterEach(cleanup)

const app = (over: Partial<AppView> = {}): AppView => ({ id: 'shop', name: 'shop', path: '/h/ACRYL/shop', blend: 'acrylblends.notes', madeBy: 'person', surface: 'web', state: 'running', address: 'http://127.0.0.1:3101/?token=t', ...over })
const state = (apps: AppView[]): StateResponse => ({ apps, appsFolder: '/h/ACRYL', starters: [], job: null })
const LIVE: ShareLiveView = { available: true, phase: 'live', present: true, gate: false, web: 'https://webboxes.ai', url: 'https://shop.webboxes.ai' }
const OFF: ShareLiveView = { available: true, phase: 'off', present: true, gate: false, web: 'https://webboxes.ai' }
const DESCRIPTION = {
  available: true, gate: false, web: 'https://webboxes.ai',
  routes: [
    { method: 'GET', path: '/', kind: 'app' as const },
    { method: 'POST', path: '/api/chat', kind: 'app' as const, risk: 'key' as const },
    { method: 'DELETE', path: '/api/conversations/:id', kind: 'app' as const },
    { method: 'GET', path: '/api/state', kind: 'support' as const },
  ],
}

function fake(initial: StateResponse, over: Partial<LauncherApi> = {}): LauncherApi {
  return {
    state: vi.fn(async () => initial), health: vi.fn(async () => ({ node: '24', npm: '11', modelKey: false, home: '/h', keyMask: null })),
    blends: vi.fn(async () => []), pluginCatalog: vi.fn(async () => ({ domains: [], kinds: [], plugins: [] })), add: vi.fn(async () => initial), remove: vi.fn(async () => initial),
    inApplications: vi.fn(async () => initial), create: vi.fn(async () => initial), start: vi.fn(async () => initial), update: vi.fn(async () => initial), buildInstaller: vi.fn(async () => initial),
    teamRelease: vi.fn(async () => initial), updateSelf: vi.fn(async () => initial), stop: vi.fn(async () => initial), openAde: vi.fn(async () => initial), assistantFolder: vi.fn(async () => '/h/ACRYL'),
    plugins: vi.fn(async () => []), pullPlugin: vi.fn(async () => ({ text: '', plugins: [] })), publishPlan: vi.fn(async () => { throw new Error('no') }), publish: vi.fn(async () => { throw new Error('no') }),
    sharePlan: vi.fn(async () => { throw new Error('no') }), github: vi.fn(async () => ({ available: false, login: null, workflow: false })),
    githubStart: vi.fn(async () => ({ userCode: '', verificationUri: '', interval: 1 })), githubPoll: vi.fn(async () => ({ state: 'pending' as const })), githubDisconnect: vi.fn(async () => ({ available: false, login: null, workflow: false })),
    share: vi.fn(async () => { throw new Error('no') }), openLinkAck: vi.fn(async () => {}),
    shareLive: vi.fn(async () => ({})), shareDescribe: vi.fn(async () => DESCRIPTION), shareStart: vi.fn(async () => OFF), shareStop: vi.fn(async () => ({ ...OFF, phase: 'stopped' as const, url: 'https://shop.webboxes.ai' })), shareCancel: vi.fn(async () => OFF),
    ...over,
  }
}

function open(api: LauncherApi, openExternal: (url: string) => void = () => {}): void {
  render(<LauncherScreen api={api} visibility={new LauncherVisibility(true)} openExternal={openExternal} />)
}

describe('Share live in Control Center', () => {
  it('shows the button only while the switch is on, and an old app gets the update action instead', async () => {
    const off = fake(state([app()]), { shareLive: vi.fn(async () => ({ shop: { available: false, phase: 'off' as const, present: true } })) })
    open(off)
    await screen.findByRole('heading', { name: 'shop' })
    await waitFor(() => { expect(off.shareLive).toHaveBeenCalled() })
    expect(screen.queryByRole('button', { name: 'Share live' })).toBeNull()
    cleanup()

    const on = fake(state([app()]), { shareLive: vi.fn(async () => ({ shop: OFF })) })
    open(on)
    expect(await screen.findByRole('button', { name: 'Share live' })).toBeTruthy()
    cleanup()

    const old = fake(state([app({ update: '0.2.0' })]), { shareLive: vi.fn(async () => ({ shop: { available: true, phase: 'off' as const, present: false } })) })
    open(old)
    fireEvent.click(await screen.findByRole('button', { name: 'Update this app to share it live' }))
    await waitFor(() => { expect(old.update).toHaveBeenCalledWith('shop') })
    cleanup()

    // No newer release to bring in: a sentence, never a button that can only fail.
    const stuck = fake(state([app()]), { shareLive: vi.fn(async () => ({ shop: { available: true, phase: 'off' as const, present: false } })) })
    open(stuck)
    expect(await screen.findByText(/Made before Share live/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Update this app to share it live' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Share live' })).toBeNull()
  })

  it('previews in plain words with the route list folded under Show every address, and warns about a declared key route', async () => {
    const api = fake(state([app()]), { shareLive: vi.fn(async () => ({ shop: OFF })) })
    open(api)
    fireEvent.click(await screen.findByRole('button', { name: 'Share live' }))
    const panel = await screen.findByRole('group', { name: 'Share shop live' })
    expect(await within(panel).findByText('Visitors can do everything the app itself can do, also what costs you money.')).toBeTruthy()
    expect(within(panel).getByText('Some routes use your AI key. Anyone with the link can use it.')).toBeTruthy()
    expect(within(panel).getByText("Visitors can open the app's pages")).toBeTruthy()
    expect(within(panel).getByText('Visitors can add and change its data')).toBeTruthy()
    expect(within(panel).getByText('Visitors can delete its data')).toBeTruthy()
    expect(within(panel).getByText('Visitors can use your AI key')).toBeTruthy()
    const addresses = within(panel).getByText('Show every address')
    expect(addresses.closest('details')?.open).toBe(false)
    expect(within(panel).getByText('/api/chat')).toBeTruthy()
    expect(within(panel).getByText('uses your AI key')).toBeTruthy()
    expect(within(panel).getByText('app data')).toBeTruthy()
  })

  it('says in plain words when the app has its own sign-in gate', async () => {
    const api = fake(state([app()]), { shareLive: vi.fn(async () => ({ shop: { ...OFF, gate: true } })) })
    open(api)
    fireEvent.click(await screen.findByRole('button', { name: 'Share live' }))
    expect(await screen.findByText('This app has its own sign-in and cannot be shared yet.')).toBeTruthy()
  })

  it('shows the code, opens the browser once, reopens it from the button, and cancels', async () => {
    const opened: string[] = []
    let current: ShareLiveView = OFF
    const api = fake(state([app()]), {
      shareLive: vi.fn(async () => ({ shop: current })),
      shareStart: vi.fn(async () => { current = { ...OFF, phase: 'approving' as const, code: 'ABCD-EFGH', approveUrl: 'https://webboxes.ai/share/allow?code=ABCD-EFGH' }; return current }),
    })
    open(api, url => opened.push(url))
    fireEvent.click(await screen.findByRole('button', { name: 'Share live' }))
    const panel = await screen.findByRole('group', { name: 'Share shop live' })
    await within(panel).findByText('Visitors can do everything the app itself can do, also what costs you money.')
    fireEvent.click(within(panel).getByRole('button', { name: 'Share live' }))
    expect(await within(panel).findByText('ABCD-EFGH')).toBeTruthy()
    expect(opened).toEqual(['https://webboxes.ai/share/allow?code=ABCD-EFGH'])
    expect(within(panel).getByText('Waiting for your approval...')).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: 'Open webboxes.ai to allow' }))
    expect(opened).toEqual(['https://webboxes.ai/share/allow?code=ABCD-EFGH', 'https://webboxes.ai/share/allow?code=ABCD-EFGH'])
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => { expect(api.shareCancel).toHaveBeenCalledWith('shop') })
  })

  it('shows the address with Copy, Open and Stop sharing, marks the app Live on the card and the header, and Start again returns to the preview', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const opened: string[] = []
    let current: ShareLiveView = LIVE
    const api = fake(state([app()]), { shareLive: vi.fn(async () => ({ shop: current })), shareStop: vi.fn(async () => { current = { ...LIVE, phase: 'stopped' as const }; return current }) })
    open(api, url => opened.push(url))
    fireEvent.click(await screen.findByRole('button', { name: 'Share live' }))
    const panel = await screen.findByRole('group', { name: 'Share shop live' })
    expect(within(panel).getByText('https://shop.webboxes.ai')).toBeTruthy()
    expect(within(panel).getByText('Live')).toBeTruthy()
    // Mark on the app card and in the detail header.
    const card = document.querySelector('.acrylHomeApp:not([data-code])') as HTMLElement
    expect(within(card).getByText('Live')).toBeTruthy()
    expect(document.querySelectorAll('.acrylHomePanelTop .acrylHomePill[data-kind="live"]').length).toBeGreaterThan(0)
    fireEvent.click(within(panel).getByRole('button', { name: 'Copy' }))
    await waitFor(() => { expect(writeText).toHaveBeenCalledWith('https://shop.webboxes.ai') })
    expect(within(panel).getByRole('button', { name: 'Copied' })).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: 'Open' }))
    expect(opened).toEqual(['https://shop.webboxes.ai'])
    expect(within(panel).getByText(/Quitting Control Center stops this Web app, so sharing stops too\./u)).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: 'Stop sharing' }))
    await waitFor(() => { expect(api.shareStop).toHaveBeenCalledWith('shop') })
    expect(await within(panel).findByText('Sharing is off. Start it again without approving again: you get the same address back.')).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: 'Start again' }))
    expect(await within(panel).findByText('Show every address')).toBeTruthy()
  })

  it('keeps the Share live button, the Live mark and Stop sharing while the switch reads off during an active share, and says closed from here when the stop was not confirmed', async () => {
    const api = fake(state([app()]), {
      shareLive: vi.fn(async () => ({ shop: { ...LIVE, available: false } })),
      shareStop: vi.fn(async () => ({ ...LIVE, available: false, phase: 'stopped' as const, stopUnconfirmed: true })),
    })
    open(api)
    expect(await screen.findByRole('button', { name: 'Share live' })).toBeTruthy()
    const card = document.querySelector('.acrylHomeApp:not([data-code])') as HTMLElement
    expect(within(card).getByText('Live')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Share live' }))
    const panel = await screen.findByRole('group', { name: 'Share shop live' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Stop sharing' }))
    await waitFor(() => { expect(api.shareStop).toHaveBeenCalledWith('shop') })
    expect(await within(panel).findByText(/Sharing is off\. The address is closed from here: webboxes\.ai did not answer to be told/u)).toBeTruthy()
    cleanup()
    for (const phase of ['approving', 'starting', 'offline'] as const) {
      const share = {
        ...LIVE, available: false, phase,
        ...(phase === 'approving' ? { code: 'ABCD-EFGH', approveUrl: 'https://webboxes.ai/share/allow?code=ABCD-EFGH' } : {}),
      }
      const other = fake(state([app()]), { shareLive: vi.fn(async () => ({ shop: share })) })
      open(other)
      expect(await screen.findByRole('button', { name: 'Share live' }), phase).toBeTruthy()
      cleanup()
    }
  })

  it('says what happens when Control Center quits for a Desktop app that goes on running', async () => {
    const api = fake(state([app({ surface: 'desktop' })]), { shareLive: vi.fn(async () => ({ shop: LIVE })) })
    open(api)
    fireEvent.click(await screen.findByRole('button', { name: 'Share live' }))
    expect(await screen.findByText(/Quitting Control Center leaves this Desktop app running, so sharing stays on until you close the app or stop sharing\./u)).toBeTruthy()
  })

  it('shows the Live mark again when Control Center opens while the app kept sharing', async () => {
    // The app is not tracked as started by this session, but its door reports the live share.
    const { address: _address, ...stopped } = app({ state: 'stopped' })
    const api = fake(state([stopped]), { shareLive: vi.fn(async () => ({ shop: LIVE })) })
    open(api)
    await waitFor(() => { expect(document.querySelector('.acrylHomeApp .acrylHomePill[data-kind="live"]')).toBeTruthy() })
    expect(screen.getAllByText('Live').length).toBeGreaterThan(0)
  })

  it('says each outcome in plain words: blocked, removed, the monthly limit, too many shared apps, cancelled and the code ran out', async () => {
    for (const [phase, said] of [
      ['blocked', 'Sharing is blocked for this app.'],
      ['removed', 'This share was removed on webboxes.ai.'],
      ['limited', "This month's traffic limit is reached."],
      ['tooMany', 'You already share as many apps as your plan allows.'],
      ['cancelled', 'Cancelled in the browser.'],
      ['expired', 'The code ran out.'],
      ['replaced', 'Another computer took over this share.'],
    ] as const) {
      const api = fake(state([app()]), { shareLive: vi.fn(async () => ({ shop: { ...OFF, phase } })) })
      open(api)
      fireEvent.click(await screen.findByRole('button', { name: 'Share live' }))
      expect(await screen.findByText(said as string), phase).toBeTruthy()
      cleanup()
    }
  })

  it('describes the Publish and Share live buttons on hover and for screen readers, and keeps Stop separate', async () => {
    const api = fake(state([app()]), { shareLive: vi.fn(async () => ({ shop: LIVE })) })
    open(api)
    const share = await screen.findByRole('button', { name: 'Publish' })
    expect(share.getAttribute('title')).toBe('Every way to share or move this app: save it to GitHub, build an installer, deploy it to WebBoxes.ai, or publish a plugin')
    expect(document.getElementById(share.getAttribute('aria-describedby') ?? '')?.textContent).toBe(share.getAttribute('title'))
    const live = screen.getByRole('button', { name: 'Share live' })
    expect(live.getAttribute('title')).toBe('Share this running app live at a webboxes.ai address anyone with the link can open')
    expect(document.getElementById(live.getAttribute('aria-describedby') ?? '')?.textContent).toBe(live.getAttribute('title'))
    fireEvent.click(live)
    const panel = await screen.findByRole('group', { name: 'Share shop live' })
    expect(within(panel).getByRole('button', { name: 'Stop sharing' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
  })
})
