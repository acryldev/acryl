/**
 * Keys never travel (spec 030 FR-023). Before a session is sent, every piece of text it holds is scanned for what looks like a secret; each is named
 * (what it looks like and where) and replaced in the copy that is sent. The local session is never changed: the plan it was made from stays as it was.
 *
 * The shapes are the ones the box refuses on import (webboxesai `session-move.mjs`, `KEY_SHAPES`), so a copy stripped here passes there.
 */

import type { Block, MovePlan, PlannedResult, PlannedStep, PlannedTurn } from './plan.ts'

/** The shapes of secrets that must never travel: provider keys, WebBoxes box tokens, private keys, and common cloud and git tokens. */
export const KEY_SHAPES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bsk-[A-Za-z0-9_-]{20,}/g, 'a provider API key'],
  [/\bwbm_[A-Za-z0-9_-]{40,}/g, 'a WebBoxes box token'],
  // The whole block: the header is what the box looks for, but the key itself is the lines after it (to its END line, or to the end of the text).
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, 'a private key'],
  [/\bAKIA[0-9A-Z]{16}\b/g, 'an AWS access key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, 'a GitHub token'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, 'a Slack token'],
]

export interface KeyFinding {
  /** What it looks like, in the words the box uses. */
  readonly what: string
  /** Where in the session, without the text itself. */
  readonly where: string
}

/** The question the terminal asks before sending a copy whose keys were removed; the app asks with its own buttons. */
export const KEY_REMOVAL_PROMPT = 'Send the copy without them? [y/N] '

/** What the person is told before a copy with removed keys is sent: the count, the promise that the local session keeps them, and each one by what and where. */
export function keyRemovalText(findings: readonly KeyFinding[]): string {
  const count = findings.length
  return [
    `Found ${count} thing${count === 1 ? '' : 's'} that look${count === 1 ? 's' : ''} like keys. They are removed from the copy that is sent (your local session keeps them):`,
    ...findings.map((finding) => `  - ${finding.what} in ${finding.where}`),
  ].join('\n')
}

type Ok = Extract<MovePlan, { ok: true }>

export function stripKeys(plan: Ok): { readonly plan: Ok; readonly findings: readonly KeyFinding[] } {
  const findings: KeyFinding[] = []
  const clean = (text: string, where: string): string => {
    let out = text
    for (const [shape, what] of KEY_SHAPES) {
      out = out.replace(shape, () => {
        findings.push({ what, where })
        return `[removed: ${what}]`
      })
    }
    return out
  }
  const turns = plan.turns.map((turn, turnIndex): PlannedTurn => {
    const at = `turn ${turnIndex + 1}`
    return {
      ...turn,
      input: clean(turn.input, `the message from the person in ${at}`),
      steps: turn.steps.map((step, stepIndex): PlannedStep => {
        const stepAt = `${at}, step ${stepIndex + 1}`
        return {
          blocks: step.blocks.map((block): Block => {
            if (block.kind === 'toolCall') return { ...block, arguments: clean(block.arguments, `the arguments of a tool call in ${stepAt}`) }
            return { ...block, text: clean(block.text, block.kind === 'reasoning' ? `the model's reasoning in ${stepAt}` : `a model message in ${stepAt}`) }
          }),
          results: step.results.map((result): PlannedResult => ({ ...result, text: clean(result.text, `a tool result in ${stepAt}`) })),
        }
      }),
    }
  })
  return { plan: { ...plan, turns }, findings }
}
