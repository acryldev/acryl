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
- Fail-closed encoding and content-type rules (both carriers, `filterWatcherPayload` / `filterWatcherResponse`):
  - `Content-Encoding` (`gzip`/`x-gzip`, `br`, `deflate`) is decoded before filtering and removed from the watcher response; an unknown or undecodable encoding, or invalid JSON, is refused with `403 watch_secret`. Encoded bodies are never passed through.
  - A non-JSON response from a route that must answer JSON is refused with `403 watch_secret`. The covered routes are `/api/acryl-workspace/*`, `/api/acryl-versions/*`, `/api/acryl-blends-frame/chat-saves`, `/api/changes.*`, `/api/workspaceFiles/*`, `/api/session.export` and `/api/session.markdown`; the only allowlisted non-JSON watcher response is `/api/acryl-workspace/projects/events` (the project-registry SSE stream, which carries no file content or diff).
  - A `git/diff` watcher request with no `file` query or an empty one is refused at the watch level; a JSON unified diff (for example a whole-repository diff) has every `diff --git` section for a secret path removed by `redactUnifiedDiff`, keeping the other files' sections. Non-JSON diffs and git log patches are refused by the non-JSON rule.
  - `versions.log` runs `git log --format=... -n <limit>` with fixed arguments and never forwards `-p`/patch query flags to git; a route test sends `?patch=1&p=1&-p=1&stat=1` and gets only commit metadata, no patches or `.env` values.
- `mayRequest` also refuses a watcher's secret `file` query on `/api/acryl-workspace/git/diff` (with `watch_secret`), and POST writes whose last path segment looks like a read verb: `/api/acryl-workspace/files/entry` (rename/delete could otherwise make a secret file readable), `/api/acryl-workspace/projects`, `/api/acryl-workspace/brief` and `/api/acryl-workspace/agent-status`.

Covered watcher paths: git diff, git status changes, git search hits, files tree, file read/tree/entry, chat saves, changes summary and changes diff, workspaceFiles read RPC (JSON text), list and search RPCs. Prompt or local requests are unchanged.

## Tests

- `plugins/node-server/tests/person.spec.ts`: creates a real git repository, commits `.env` with `OLD_SECRET_VALUE_123`, commits the change to `NEW_SECRET_VALUE_456`, and edits it to `WORKING_SECRET_789`; serves the real `git diff` output plus the status/tree/search/chat-save/changes/RPC response shapes. A watcher request sees none of the three values and no `.env` path in the diff refusal, status, tree, search hits, chat saves, changes summary (`total`/`added`/`deleted` adjusted) or RPC list/search; the changes diff and RPC read are refused `403 watch_secret`; prompt-level callers still receive the full values. Watcher POSTs to the four write paths are refused before routing.
  - Encoded responses (gzip, br, deflate) are decoded and filtered; an unknown encoding (`zstd`) is refused. A whole-repository JSON diff loses the `.env` section and keeps `keep.txt`; a JSON `git log -p` is redacted by section; non-JSON text diffs (`text/x-diff`), raw file text (`text/plain`), and session exports (`text/markdown`, `application/zip`) are refused with no secret value; prompt-level callers get the full bodies.
  - `plugins/web-server/tests/watcher.spec.ts`: raw webServer JSON routes under `/api/acryl-workspace/*` (complete, chunked, flushed headers, gzip, immutable) filter watchers, refuse a secret diff/read with no secret in the body, decode an encoded JSON body before filtering, refuse a `text/x-diff` body, return the full body to a prompt caller, and never serve a watcher-filtered body from the compressed cache to a prompt caller.
- `plugins/versions/tests/route.spec.ts`: adds the log-with-patches test described above.

Known limit (left as is by decision): watching a terminal means seeing what the terminal prints. The output-only terminal stream (`/api/acryl-workspace/pty/watch`) is not filtered; if a process prints a secret file's content to a terminal, watchers see it as terminal output. The filter covers diffs, file lists, file reads, search, tree entries, chat saves, changes summaries and exports.

Local checks: `@acryldev/node-server` tests 581 passed, typecheck green; `@acryldev/web-server` tests 23 passed, typecheck green; `@acryldev/versions` route tests 7 passed; `lint:library` green. Full z370n gate run on the branch commit.
