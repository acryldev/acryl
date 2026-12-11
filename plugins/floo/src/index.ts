/**
 * The Floo hosting kit for Blends. Floo runs a Blend in production (hosting,
 * managed Postgres, auth, scheduled jobs and storage), and everything about
 * that deployment is managed through Floo's MCP server, so this package is
 * deliberately small: it names the MCP endpoint an agent connects to in
 * order to deploy and manage the Blend, and it reads the environment Floo
 * gives the running app. It depends on no other workspace package and
 * speaks no protocol of its own.
 *
 * Docs: https://getfloo.com/docs/guides/mcp
 */

/** Floo's remote MCP server (Streamable HTTP). */
export const FLOO_MCP_URL = 'https://api.getfloo.com/mcp'

type Env = Record<string, string | undefined>

export interface FlooMcpServer {
  /** Server name in an MCP client config. */
  readonly name: 'floo'
  /** Streamable HTTP endpoint. */
  readonly url: string
  /**
   * Present only when `FLOO_KEY` is set. Without it, the client signs in
   * with OAuth instead; either way the same tools are available.
   */
  readonly headers?: Readonly<Record<string, string>>
}

/**
 * The Floo MCP server entry for an agent's MCP client config, so the agent
 * can deploy this Blend to Floo and manage its Postgres, auth, scheduled
 * jobs and storage. Set `FLOO_KEY` to the user's Floo API key to
 * authenticate with a bearer token, or leave it unset for OAuth sign-in.
 */
export function flooMcpServer(env: Env = process.env): FlooMcpServer {
  const key = env.FLOO_KEY
  return key
    ? { name: 'floo', url: FLOO_MCP_URL, headers: { Authorization: `Bearer ${key}` } }
    : { name: 'floo', url: FLOO_MCP_URL }
}

export interface FlooRuntimeEnv {
  /** Port the app must listen on (`PORT`). */
  readonly port: number
  /**
   * Connection string for the app's Floo managed Postgres (`DATABASE_URL`),
   * ready for `@acryldev/db-postgres`: `openDb({ url: databaseUrl, ... })`.
   */
  readonly databaseUrl: string
}

/**
 * The environment a Blend runs with on Floo: `PORT` to listen on and
 * `DATABASE_URL` for its managed Postgres. Throws one plain error naming
 * every missing or invalid variable, so a misconfigured deploy fails at
 * startup instead of on the first request.
 */
export function flooRuntimeEnv(env: Env = process.env): FlooRuntimeEnv {
  const problems: string[] = []
  const port = Number(env.PORT)
  if (!env.PORT || !Number.isInteger(port) || port <= 0 || port > 65535)
    problems.push('PORT (the port Floo routes traffic to)')
  if (!env.DATABASE_URL) problems.push('DATABASE_URL (the Floo managed Postgres connection string)')
  if (problems.length > 0)
    throw new Error(`This Blend is missing its Floo environment: set ${problems.join(' and ')}.`)
  return { port, databaseUrl: env.DATABASE_URL as string }
}
