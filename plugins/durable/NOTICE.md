# Notice

`@acryldev/durable` is a port of parts of [earendil-works/pi](https://github.com/earendil-works/pi), which is MIT licensed:
Copyright (c) 2026 Earendil Inc. The upstream license text is in [LICENSE](LICENSE); the notice for the TypeBox format
checkers inside pi-schema is in [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES/typebox-LICENSE).

- Source: `https://github.com/earendil-works/pi`, commit `203feefb97725c489576acdab3669b173778442d` (2026-12-04), packages
  `durable` (pi-durable 1.8.0), `chord`, `schema`, `telemetry` and `ai` (all 1.8.0); brought to commit
  `fd7752ffd` (2026-12-13, pi-durable 1.10.0) on 2026-12-13: upstream's changes to every ported durable file and test, the
  retry patterns of `ai/src/utils/retry.ts`, and `codemode/src/names.ts` as `src/codemode/names.ts` (the tool task's
  name matching needs it; the rest of code mode stays out).
- Decision: owner, 2026-12-04, webboxesai spec 030 question 1, option C (port, after the spike of option A).
- The first commit of this directory in git (`durable: verbatim copy of pi-durable 1.8.0 ...`) is the unchanged upstream
  text at the paths below. Every later commit is a change; `git diff <that commit> HEAD -- plugins/durable` reviews all of
  them against upstream. Upstream fixes after 203feef are taken by hand, on purpose.

## Where upstream files live here

| Here | Upstream | State |
|---|---|---|
| `src/` (root files), `src/harness`, `src/session`, `src/storage/{memory,scan,sqlite}`, `src/env`, `src/tools`, `src/testing` | `packages/durable/src/...` (same paths) | imports rewired; the changes listed below |
| `src/kernel/{context,delta,json,watch,output,sqlite}` | `packages/chord/src/...` | the 15 files durable imports, imports rewired only |
| `src/schema` | `packages/schema/src` | all of pi-schema, imports rewired only |
| `src/telemetry/{index,noop,metrics,memory}.ts` | `packages/telemetry/src` | verbatim apart from imports (`render` and `testing` are not ported) |
| `src/model/types.ts` | `packages/ai/src/types.ts` | trimmed (below) |
| `src/model/utils/{estimate,overflow,retry,streaming-json,json-parse,transcript,text,uuid,validation,event-stream,diagnostics,identity,version}.ts`, `src/model/session-resources.ts` | `packages/ai/src/utils/...` | verbatim except `identity.ts` and `version.ts` (below) |
| `src/model/providers/faux.ts`, `providers/transform-messages.ts` | `packages/ai/src/providers/faux.ts`, `src/api/transform-messages.ts` | faux: two lines changed; transform-messages: verbatim |
| `test/*.test.ts`, support files | `packages/durable/test` | 84 of 110 test files; see below |
| `test/kernel` | `packages/chord/test` | 19 files |
| `test/schema` | `packages/schema/test` | 7 files |

## What was changed

- **Model layer replaced** (`src/model/models.ts`, `lazy.ts`, `providers/openai-completions.ts`, `providers/deepseek.ts`, all new).
  pi-ai's `Models` (catalog, credential stores, OAuth, image and classifier operations, 20 provider SDK adapters) is not
  here. `Models` is the five methods the Harness calls (`getModel`, `streamSimple`, `completeSimple`, `fetchDeferred`,
  `cancelDeferred`) plus read access to providers, over a provider that is a model list and a stream function. Request
  failures end the stream with an error `AssistantMessage`, as upstream. The OpenAI-compatible adapter uses `fetch` and
  server-sent events, with no vendor SDK; DeepSeek (`https://api.deepseek.com/v1`, default `deepseek-flash`, with `deepseek-v4-flash` kept as its retired alias) goes through it.
- **No pi attribution.** `DEFAULT_HARNESS_IDENTITY` is `{ attribution: null }` (upstream: `PI_ATTRIBUTION`, which sends pi.dev
  to OpenRouter, NVIDIA and OpenCode as app headers); `PI_ATTRIBUTION` is removed; the `User-Agent` is
  `acryldev-durable/<version>`.
- **types.ts trimmed**: the per-API option map, the image and classifier model types, provider compat tables and the model
  schema types (now plain TypeScript instead of pi-schema schemas) are gone; the message, tool, usage, model and event types
  durable uses are unchanged.
- **`RegistryValue`** (chord registries are not ported) is declared in `src/harness/registry-reader.ts` as the structural
  interface the reader uses.
- `src/session/writer.ts`: one cast, because `@types/node` declares no `MessagePort.onmessage` (a path used only where there is no
  `setImmediate`).
- **No machine home in `src/env/node.ts`**: `NodeExecutionEnv` takes an optional `home` and expands a leading `~` against it. Upstream called
  `os.homedir()`; here an app's home comes only from its instance (`tests/bulkhead.spec.ts`), and without `home` a `~` stays an ordinary
  relative path.
- **Telemetry**: kept as upstream's package (spans and metrics stay no-op unless a host passes a context). The `ai.*` spans pi-ai
  adds around each model request (`observeModelRequest`) are not ported.

## What was not ported

Code mode (`src/codemode`), images and photon, tool search, the JSONL, IndexedDB, Cloudflare and chord-store storage adapters, the
chord registries, host, link, web and TUI layers, the Cloudflare workers tests and the benchmarks. Test files left out, with the
reason: 11 codemode and image suites and `tool-search`, `search` (code mode and tool search), `jsonl-storage`, `session-adoption`,
`harness-read-only` (JSONL), `indexeddb-storage`, `sqlite-cloudflare`, `sqlite-facade`, `store-storage*`, `harness-observers`
(chord store), `harness-registry-reader` (chord registries), `harness-telemetry` (drives code mode), and the two
`*-cache-e2e` suites (network, Anthropic). One case of `storage-runtime-boundary` (the JSONL subpath) is removed. pi-schema's
JSON-Schema-Test-Suite conformance run and its benchmarks (1.5 MB of fixtures, ajv and zod comparisons) are not carried.
