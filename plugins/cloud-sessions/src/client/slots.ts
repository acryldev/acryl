/** Register one client slot entry through the page's slot service without importing another package's runtime. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ComponentType } from 'react'

interface SlotRegisterOptions {
  readonly name: string
  readonly id: string
  readonly order: number
  readonly label?: string
  readonly locale?: string
  readonly inject?: () => Record<string, unknown>
}

interface SlotContext {
  slots: {
    inject(slot: string, register: () => unknown): unknown
    register(options: SlotRegisterOptions, component: unknown): unknown
  }
}

/** Wait for the slot's declaration, then register the component with its cell id, locale and injected face. */
export function registerSlot<P extends object>(
  ctx: ClientContext,
  slot: string,
  options: Omit<SlotRegisterOptions, 'name'>,
  component: ComponentType<P>,
): unknown {
  const slots = (ctx as unknown as SlotContext).slots
  return slots.inject(slot, () => slots.register({ name: slot, ...options }, component))
}
