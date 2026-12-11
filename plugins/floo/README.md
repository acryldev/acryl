# @acryldev/floo

The Floo hosting kit for Blends. [Floo](https://getfloo.com) builds and runs production web apps with your agent: hosting, Postgres, auth, scheduled jobs and storage, all managed through its MCP server. This package is the two calls a Blend needs for that, modeled on `@acryldev/webboxes-kit`: one to deploy, one to run.

## Deploy: give your agent the Floo MCP server

```ts
import { flooMcpServer } from '@acryldev/floo'

const server = flooMcpServer() // { name: 'floo', url: 'https://api.getfloo.com/mcp', headers? }
```

Add that entry to your agent's MCP client config (Streamable HTTP). Set `FLOO_KEY` to your Floo API key to authenticate with a bearer token, or leave it unset and sign in with OAuth. The agent then deploys the Blend to Floo and manages its managed Postgres, auth, scheduled jobs, storage, secrets and logs through Floo's MCP tools. See the [Floo MCP guide](https://getfloo.com/docs/guides/mcp).

## Run: read the environment Floo gives the app

```ts
import { createServer } from 'node:http'
import { flooRuntimeEnv } from '@acryldev/floo'
import { openDb } from '@acryldev/db-postgres/open'

const { port, databaseUrl } = flooRuntimeEnv() // PORT and DATABASE_URL, checked at startup
const { db } = await openDb({ url: databaseUrl, migrations: new URL('./migrations/', import.meta.url) })

createServer((req, res) => res.end('my Blend, running on Floo')).listen(port)
```

`DATABASE_URL` is the connection string for the app's Floo managed Postgres, so the existing `@acryldev/db-postgres` provider works unchanged: app code still depends on the `db` port only. `flooRuntimeEnv()` throws one error naming every missing variable, so a misconfigured deploy fails at startup instead of on the first request. Pass an env object (`flooRuntimeEnv({ PORT: '3000', DATABASE_URL: '...' })`) to run the same code locally.

Not in this first slice: a Cordis provider row (`inject: ['floo']`) and publishing to npm. The kit speaks no protocol of its own and depends on no other workspace package; deployment itself happens through the Floo MCP server, not through this library.
