// @vitest-environment jsdom

/** The frame's chat rows render the `workspace.session.action` seat, the same seat the IDE's workspace tree renders. */

import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FrameState, GitRemoteState } from '../src/contract.ts'
import type { BranchChatsPort } from '../src/client/branch-chats.ts'
import type { GitSyncPort } from '../src/client/git-sync.ts'
import { LeftPanel, type BranchesPort, type ChatsPort, type FeedbackPort } from '../src/client/LeftPanel.tsx'
import { SwitchRequests } from '../src/client/switch-request.ts'
import { FrameTabs } from '../src/client/tabs.ts'
import type { VersionsPort } from '../src/client/versions.ts'

// The client bundle is a Module Loader factory, not a node module; the row test needs none of its rendering.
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

const ROWS = [{ id: 'cold-chat', title: 'Cold chat', current: false }] as const
const OPEN = new Set(['cold-chat'])
const ASSIGNMENTS = {}

function setup() {
  const chats: ChatsPort = {
    getSnapshot: () => ROWS,
    subscribe: () => () => {},
    open: vi.fn(),
    create: async () => undefined,
    startChat: async () => undefined,
    openPrimary: () => {},
    show: () => {},
    closeChat: () => {},
  }
  const versions: VersionsPort = {
    log: async () => ({
      path: STATE.appRoot,
      branch: 'main',
      upstream: '',
      ahead: 0,
      behind: 0,
      entries: [],
    }),
    save: async () => {},
    restore: async () => {},
    shared: async () => [],
  }
  const tabs = new FrameTabs()
  const feedback: FeedbackPort = {
    api: {
      read: async () => ({ available: false, notes: [] }),
      markSeen: async () => {},
      shotUrl: () => '',
    },
    hand: async () => false,
  }
  const branches: BranchesPort = {
    api: { create: async () => {}, switchTo: async () => {} },
    changed: async () => {},
    switchTo: async () => {},
  }
  const branchChats: BranchChatsPort = {
    getSnapshot: () => ASSIGNMENTS,
    getOpen: () => OPEN,
    isOpenKnown: () => true,
    subscribe: () => () => {},
  }
  const remote: GitRemoteState = { kind: 'no-remote' }
  const gitSync: GitSyncPort = {
    remote: async () => remote,
    planPush: async () => {
      throw new Error('not used')
    },
    push: async () => {
      throw new Error('not used')
    },
    pull: async () => {
      throw new Error('not used')
    },
  }
  return { chats, versions, tabs, feedback, branches, branchChats, gitSync }
}

describe('LeftPanel chat rows', () => {
  it('renders the workspace.session.action seat for a chat row with its session id', () => {
    const props = setup()
    const { container } = render(
      <LeftPanel
        state={STATE}
        readState={async () => STATE}
        chats={props.chats}
        versions={props.versions}
        tabs={props.tabs}
        feedback={props.feedback}
        branches={props.branches}
        branchChats={props.branchChats}
        switchRequests={new SwitchRequests()}
        showTab={() => {}}
        onVersionLabel={() => {}}
        gitSync={props.gitSync}
        renderSessionAction={(sessionId) => (
          <button type="button" aria-label={`Continue in the cloud ${sessionId}`}>
            cloud
          </button>
        )}
      />,
    )
    const row = container.querySelector('.acrylBlendsChatItem')
    expect(row).not.toBeNull()
    expect(row?.querySelector('.acrylBlendsChatAction button')?.getAttribute('aria-label')).toBe(
      'Continue in the cloud cold-chat',
    )
    fireEvent.click(row?.querySelector('.acrylBlendsItem') as HTMLButtonElement)
    expect(props.chats.open).toHaveBeenCalledWith('cold-chat')
  })

  it('leaves the chat row without an action seat when no plugin fills it', () => {
    const props = setup()
    const { container } = render(
      <LeftPanel
        state={STATE}
        readState={async () => STATE}
        chats={props.chats}
        versions={props.versions}
        tabs={props.tabs}
        feedback={props.feedback}
        branches={props.branches}
        branchChats={props.branchChats}
        switchRequests={new SwitchRequests()}
        showTab={() => {}}
        onVersionLabel={() => {}}
        gitSync={props.gitSync}
      />,
    )
    expect(container.querySelector('.acrylBlendsChatItem')).not.toBeNull()
    expect(container.querySelector('.acrylBlendsChatAction')).toBeNull()
  })
})
