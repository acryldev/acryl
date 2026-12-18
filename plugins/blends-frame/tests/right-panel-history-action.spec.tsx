// @vitest-environment jsdom

/** History rows in the frame's right panel render the same `workspace.session.action` seat as the left-panel chat rows. */

import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FrameState } from '../src/contract.ts'
import type { BranchChatsPort } from '../src/client/branch-chats.ts'
import type { GitSyncPort } from '../src/client/git-sync.ts'
import type { ChatsPort } from '../src/client/LeftPanel.tsx'
import { RightPanel } from '../src/client/RightPanel.tsx'
import { SwitchRequests } from '../src/client/switch-request.ts'
import { FrameTabs } from '../src/client/tabs.ts'
import type { FrameTools } from '../src/client/tools.ts'
import type { VersionsPort } from '../src/client/versions.ts'

// GitView (imported statically by RightPanel) imports the Versions Module Loader bundle; this render never opens the Git tab.
vi.mock('@acryldev/versions/client', () => ({ formatRelativeTime: () => '' }))

afterEach(() => {
  cleanup()
})

const STATE: FrameState = {
  appName: 'demo',
  appRoot: '/tmp/demo',
  branches: [{ name: 'main', current: true }],
  head: 'abc',
  unsaved: 0,
}

const ROWS = [{ id: 'cold-chat', title: 'Cold chat', current: false, updatedAt: 1 }] as const
const ASSIGNMENTS = { 'cold-chat': 'main' }
const OPEN = new Set<string>()

function setup() {
  const chats: ChatsPort = {
    getSnapshot: () => ROWS,
    subscribe: () => () => {},
    open: vi.fn(),
    create: async () => undefined,
    startChat: async () => undefined,
    openPrimary: () => {},
    show: vi.fn(),
    closeChat: () => {},
  }
  const tabs = new FrameTabs()
  const branchChats: BranchChatsPort = {
    getSnapshot: () => ASSIGNMENTS,
    getOpen: () => OPEN,
    isOpenKnown: () => true,
    subscribe: () => () => {},
  }
  return { chats, tabs, branchChats }
}

describe('RightPanel History rows', () => {
  it('renders the workspace.session.action seat on a History row with its session id', () => {
    const props = setup()
    const { container, getByRole } = render(
      <RightPanel
        chats={props.chats}
        tabs={props.tabs}
        tools={{} as unknown as FrameTools}
        versions={{} as unknown as VersionsPort}
        gitSync={{} as unknown as GitSyncPort}
        state={STATE}
        branchChats={props.branchChats}
        switchRequests={new SwitchRequests()}
        renderConversation={() => <div>conversation</div>}
        renderDetails={() => null}
        details={{ subscribe: () => () => {}, getSnapshot: () => false }}
        sidebar={{ close: () => {}, expand: () => {}, onOpened: () => () => {} }}
        renderSessionAction={(sessionId) => (
          <button type="button" aria-label={`Continue in the cloud ${sessionId}`}>
            cloud
          </button>
        )}
      />,
    )
    fireEvent.click(getByRole('button', { name: /History/u }))
    const item = container.querySelector('.acrylBlendsHistoryItem')
    expect(item).not.toBeNull()
    expect(item?.querySelector('.acrylBlendsHistoryAction button')?.getAttribute('aria-label')).toBe(
      'Continue in the cloud cold-chat',
    )
  })
})
