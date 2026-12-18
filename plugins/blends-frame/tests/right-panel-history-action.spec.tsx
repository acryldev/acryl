// @vitest-environment jsdom

/** History rows in the frame's right panel render the same `workspace.session.action` seat as the left-panel chat rows. */

import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FrameState } from '../src/contract.ts'
import type { BranchChatsPort } from '../src/client/branch-chats.ts'
import type { GitSyncPort } from '../src/client/git-sync.ts'
import type { ChatsPort } from '../src/client/LeftPanel.tsx'
import { RightPanel, type AgentMenuSource } from '../src/client/RightPanel.tsx'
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

describe('RightPanel agent menu', () => {
  it('lists installed enabled catalog agents and opens the chosen one in a tab', async () => {
    const props = setup()
    const view: NonNullable<ReturnType<AgentMenuSource['getSettings']>> = {
      agents: [
        { id: 'claude', label: 'Claude', kind: 'known', enabled: false, installed: true },
        { id: 'opencode', label: 'OpenCode', kind: 'known', enabled: true, installed: true },
        { id: 'goose', label: 'Goose', kind: 'known', enabled: true, installed: false },
      ],
    }
    const agents: AgentMenuSource = { subscribe: () => () => {}, getSettings: () => view }
    const ptyStart = vi.fn(async () => ({ id: 'pty_1', status: 'running', output: '', exitCode: null, error: null }))
    const tools = {
      pty: { start: ptyStart },
      terminals: {
        ensure: () => ({
          subscribe: () => () => {},
          getSnapshot: () => ({ status: 'connecting', exitCode: null, error: null }),
          attach: () => {},
          detach: () => {},
          focus: () => {},
        }),
      },
    } as unknown as FrameTools
    const { getByRole, queryByRole } = render(
      <RightPanel
        chats={props.chats}
        tabs={props.tabs}
        tools={tools}
        agents={agents}
        versions={{} as unknown as VersionsPort}
        gitSync={{} as unknown as GitSyncPort}
        state={STATE}
        branchChats={props.branchChats}
        switchRequests={new SwitchRequests()}
        renderConversation={() => <div>conversation</div>}
        renderDetails={() => null}
        details={{ subscribe: () => () => {}, getSnapshot: () => false }}
        sidebar={{ close: () => {}, expand: () => {}, onOpened: () => () => {} }}
      />,
    )
    fireEvent.click(getByRole('button', { name: 'Open an agent, a terminal, files or git' }))
    expect(getByRole('menuitem', { name: /^OpenCode/u })).toBeTruthy()
    expect(queryByRole('menuitem', { name: /^Claude/u })).toBeNull()
    expect(queryByRole('menuitem', { name: /^Goose/u })).toBeNull()
    fireEvent.click(getByRole('menuitem', { name: /^OpenCode/u }))
    await waitFor(() => { expect(ptyStart).toHaveBeenCalledWith('opencode', '/tmp/demo') })
    await waitFor(() => {
      expect(props.tabs.getSnapshot().tabs.some(tab => tab.kind === 'pty' && tab.agent === 'opencode')).toBe(true)
    })
  })
})
