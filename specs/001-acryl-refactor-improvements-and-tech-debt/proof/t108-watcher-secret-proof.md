# T108 slice: watcher secret-file leak through diffs and file paths

Branch `fix/t108-watcher-diff`, based on `origin/main` `5d24f77bb`.

## Root fix

- `plugins/node-server/src/person.ts` owns the secret-file rule (`isSecretFile`, now ignoring trailing slashes and `.` segments) and a JSON filter for watchers (`filterWatcherJson` / `filterWatcherResponse`):
  - any array entry naming a secret file (`.env*`, keys, `.pem`/`.p12`/`.pfx`/`.keystore`/`.jks`, `id_rsa`/`id_dsa`/`id_ecdsa`/`id_ed25519`, `.npmrc`, `.netrc`, `.pgpass`, `credentials(.json)`, `secret(s).json|yaml|toml`) is dropped from `changes`, `hits`, `matches`, `entries`, `files` (string or object), and nested lists;
  - `changes.summary`-shaped responses keep `total`/`added`/`deleted` consistent after secret entries are removed;
  - a response describing one secret file (git diff, file read/content, changes diff, file stat, RPC read value) is refused as a whole with `403` and code `watch_secret`, without returning its path or content;
  - the filter runs only for a watcher-level person (`level <= WATCH_LEVEL`); prompt-level and local callers receive the unchanged response.
- `plugins/node-server/src/index.ts` applies the filter to responses from the router and from request gates for watcher-level requests.
- `plugins/web-server/src/compress.ts` applies the same filter to raw webServer responses (DSH `/api`, including `/api/changes.summary`, `/api/changes.diff` and the `workspaceFiles/*` RPC routes, and router-http mounts such as `/api/acryl-workspace/*`):
  - complete, chunked and flushed JSON responses are buffered for watcher-level requests and filtered before any compression;
  - a secret-content response becomes `403` with `x-webbox-refused: watch`;
  - watcher-level responses never populate or read the shared immutable compressed cache, so a prompt caller still gets the full response.
- `mayRequest` also refuses a watcher's secret `file` query on `/api/acryl-workspace/git/diff` (with `watch_secret`), and POST writes whose last path segment looks like a read verb: `/api/acryl-workspace/files/entry` (rename/delete could otherwise make a secret file readable), `/api/acryl-workspace/projects`, `/api/acryl-workspace/brief` and `/api/acryl-workspace/agent-status`.

Covered watcher paths: git diff, git status changes, git search hits, files tree, file read/tree/entry, chat saves, changes summary and changes diff, workspaceFiles read RPC (JSON text), list and search RPCs. Prompt or local requests are unchanged.

## Tests

- `plugins/node-server/tests/person.spec.ts`: creates a real git repository, commits `.env` with `OLD_SECRET_VALUE_123`, commits the change to `NEW_SECRET_VALUE_456`, and edits it to `WORKING_SECRET_789`; serves the real `git diff` output plus the status/tree/search/chat-save/changes/RPC response shapes. A watcher request sees none of the three values and no `.env` path in the diff refusal, status, tree, search hits, chat saves, changes summary (`total`/`added`/`deleted` adjusted) or RPC list/search; the changes diff and RPC read are refused `403 watch_secret`; prompt-level callers still receive the full values. Watcher POSTs to the four write paths are refused before routing.
- `plugins/web-server/tests/watcher.spec.ts`: raw webServer JSON routes (complete, chunked, flushed headers, gzip, immutable) filter watchers, refuse a secret diff/read with no secret in the body, return the full body to a prompt caller, and never serve a watcher-filtered body from the compressed cache to a prompt caller.

Local checks: `@acryldev/node-server` tests 581 passed, typecheck green; `@acryldev/web-server` tests 23 passed, typecheck green; `lint:library` green. Full z370n gate run on the branch commit.
