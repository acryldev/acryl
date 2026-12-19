import { exchange } from './http.ts'
import type { Permission, PermissionSource } from './types.ts'

/** The permission question must fail closed quickly: no cache, so a revoked person is refused at once. */
export const PERMISSION_TIMEOUT_MS = 1_000

/** The proof header of a fetch Request, or a proof header value passed directly. Treat the proof as opaque. */
function proofOf(source: PermissionSource): string | undefined {
  if (typeof source === 'string') return source.length > 0 ? source : undefined
  if (typeof source === 'object' && source !== null) {
    const proof = source.headers.get('webboxes-person-proof')
    return proof && proof.length > 0 ? proof : undefined
  }
  return undefined
}

/**
 * Asks the platform whether the person proved by the request may do `permission`. The platform verifies the proof; the kit never
 * builds, checks or logs it. Any non-200 answer, malformed body, network error or timeout is false.
 */
export async function platformMay(
  fetchImpl: typeof fetch,
  broker: string,
  boxId: string,
  boxToken: string,
  source: PermissionSource,
  permission: Permission,
): Promise<boolean> {
  const proof = proofOf(source)
  if (!proof) return false
  try {
    const answer = await exchange(
      fetchImpl,
      `${broker}/${boxId}/permission`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${boxToken}` },
        body: JSON.stringify({ proof, permission }),
      },
      { timeoutMs: PERMISSION_TIMEOUT_MS },
      'the permission check',
    )
    if (answer.status !== 200) return false
    const body: unknown = JSON.parse(answer.text)
    return typeof body === 'object' && body !== null && !Array.isArray(body) && (body as { allowed?: unknown }).allowed === true
  } catch {
    return false
  }
}
