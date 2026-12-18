/**
 * The part of the sessions list the cloud components read: the fields they use, declared here so no DSH package is named. DSH's slot runtime
 * hands every slot component the `useSessions` hook as a global standard prop; tests pass an equivalent hook.
 */

export interface CloudSessionRowLike {
  /** The chat's own title (DSH's durable `session/title`); absent until DSH has one. */
  readonly title?: string | null
  readonly subagent?: unknown
  readonly blank?: boolean | undefined
  readonly retainedBy?: { readonly mainView?: number } | undefined
}

export interface CloudSessionsState {
  readonly byId: Readonly<Record<string, CloudSessionRowLike | undefined>>
}

export type UseSessionsLike = <T>(selector: (state: CloudSessionsState) => T) => T

export const noSessions: UseSessionsLike = <T,>(selector: (state: CloudSessionsState) => T): T =>
  selector({ byId: {} })
