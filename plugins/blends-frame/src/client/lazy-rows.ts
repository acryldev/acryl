/**
 * The DSH client rows the launcher keeps disabled at boot and enables on first use: group A (Settings panes), group B (viewers), and the
 * group C1 display extras (tool cards, attachments, goal bar, message feedback, deliverables). The two C1 live-event rows (`ui-approval` and
 * `ui-user-questions`) are booted, not here. The host route validates every id against its own lazy set; these groups are the frame's triggers.
 */

/** Settings panes: the settings shell and the Models, session-log and Shortcuts sections. */
export const SETTINGS_CLIENT_ROWS: readonly string[] = [
  'ui-settings-general',
  'ui-settings-models',
  'ui-settings-session-log',
  'ui-shortcuts',
]

/** Viewers: Trajectory, document preview, Open in, and Plan. */
export const VIEWER_CLIENT_ROWS: readonly string[] = [
  'ui-trajectory',
  'ui-sidebar-documentpreview',
  'ui-open-in-app',
  'ui-plan',
]

/**
 * Chat display extras: tool cards, attachments, goal bar, message feedback, and deliverables. The live-event chat rows (approval,
 * user-questions) are booted so their remote waterfall listeners exist before the gateway opens its remote-event stream.
 */
export const CHAT_EXTRA_CLIENT_ROWS: readonly string[] = [
  'ui-tool',
  'ui-attachment',
  'ui-goal',
  'ui-message-feedback',
  'ui-deliverables',
]

/** The host's authenticated ensure route on the frame router. */
export const ENSURE_CLIENT_ROWS_PATH = '/api/acryl-frame/client-rows'

const ensured = new Set<string>()
const pending = new Map<string, Promise<void>>()

/**
 * Ask the host to enable rows by id, coalescing concurrent requests for the same set. A failed request clears its entry so a later
 * first-use can try again.
 * @param ids row ids from the lazy set.
 * @returns after the host has enabled and awaited the rows.
 */
export function ensureClientRows(ids: readonly string[]): Promise<void> {
  const missing = ids.filter(id => !ensured.has(id))
  if (missing.length === 0) return Promise.resolve()
  const key = [...missing].sort().join(',')
  const existing = pending.get(key)
  if (existing !== undefined) return existing
  const request = fetch(ENSURE_CLIENT_ROWS_PATH, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids: missing }),
  }).then(async (response) => {
    if (!response.ok) throw new Error(`client rows could not be loaded (HTTP ${String(response.status)})`)
    for (const id of missing) ensured.add(id)
  }).catch((error: unknown) => {
    pending.delete(key)
    throw error
  })
  pending.set(key, request)
  return request
}

/** Ensure group A (Settings panes). */
export function ensureSettingsRows(): Promise<void> {
  return ensureClientRows(SETTINGS_CLIENT_ROWS)
}

/** Ensure group B (viewers). */
export function ensureViewerRows(): Promise<void> {
  return ensureClientRows(VIEWER_CLIENT_ROWS)
}

/** Ensure the five C1 chat display rows. */
export function ensureChatExtrasRows(): Promise<void> {
  return ensureClientRows(CHAT_EXTRA_CLIENT_ROWS)
}

/** Ensure the tool row (a continued user question reopens from its tool call). */
export function ensureToolRow(): Promise<void> {
  return ensureClientRows(['ui-tool'])
}

/** Ensure the attachment row (first attachment input). */
export function ensureAttachmentRow(): Promise<void> {
  return ensureClientRows(['ui-attachment'])
}

/** Ensure the goal bar row (a goal projection exists). */
export function ensureGoalRow(): Promise<void> {
  return ensureClientRows(['ui-goal'])
}
