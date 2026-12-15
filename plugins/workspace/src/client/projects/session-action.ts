/**
 * The seat for actions a plugin adds to one chat row in the workspace left tree. The slot is declared on the workspace's
 * `desktop.sidebar` registration and rendered beside each chat row; a feature fills it with `ctx.slots.inject('workspace.session.action', ...)`
 * and receives the row's session id. The close button and every other row control stay the workspace's own.
 */

import type { PropsRenderSlots } from '@acryldev/ui/frame'

export interface WorkspaceSessionActionOwnerProps {
  /** The chat session this row shows. */
  readonly sessionId: string
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Extra actions on one chat row of the workspace tree, rendered before the row's close button in ascending order. */
    'workspace.session.action': { kind: 'list'; scope: 'root'; owner: WorkspaceSessionActionOwnerProps }
  }
}

/** The render function the workspace tree receives for its declared chat-row action seat. */
export type WorkspaceSessionActionRenderSlot = PropsRenderSlots<'workspace.session.action'>['renderSlot']
