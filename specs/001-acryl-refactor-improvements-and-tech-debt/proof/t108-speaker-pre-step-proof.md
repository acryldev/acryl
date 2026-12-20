# T108 proof: the agent reads who asked from the pre-step context

Implementation `7bca105eb766f437cb6ac7c38ea4bc7c9d2b63d2` on branch `fix/t108-speaker-pre-step` from `origin/main` at `0a386b848`. Sandbox box `t108-speaker2-0045` (id `98d6843a-1c66-4aa6-8656-5576584d670a`, organization `dysprosium`, project `Boxes`, standard engine, Blank app: ACRYL Blends 1.7.60). The box was created for this proof and deleted afterwards.

## What changed

- The composer's send gesture already posted a speaker note (`POST /api/acryl-blends-frame/speaker`) and the Host paired it with the next `turn/start` for the "Asked by" row. `plugins/blends-frame/src/speaker-context.ts` now installs the frame's `agent/pre-step` listener: on the step carrying the person's message it takes the turn's speaker from `TurnSpeakers` and appends a durable user-role notice message whose source is not `user`:
  - text: `This message was asked by <name>.`
  - source: `{ kind: 'acryl-speaker', form: 'notice', summary: 'Asked by <name>' }`.
- `plugins/blends-frame/src/pre-step.ts` holds the shared pre-step helpers (person-message match, inbox arrival time, notice source/message) used by both selection context and speaker context, so the frame still has one DSH LLM import line.
- A named person's page arms its chat while it is present (`POST /api/acryl-blends-frame/speaker/arm`, `DELETE ...?session=` on leaving): a speaker note that arrives after `turn/start` is waited for briefly (`SPEAKER_WAIT_MS = 1 s`) only while armed. Without a gate (a laptop) nothing is noted or armed.
- The existing "Asked by" row still reads `TurnSpeakers`, now also populated by the late hand-off wait.

## On the sandbox box

Built `plugins/blends-frame` from the implementation and replaced the box's `node_modules/@acryldev/blends-frame/lib/index.js` (219,227 bytes, sha256 `ca39a77b12ae0d5de3dfd067b32274d21691f8fe15e64e9efb270425f77ce33d`) and `lib/client.js` (260,787 bytes, sha256 `af2090743930c917fa0fbb075174a18f32d67ca83663f04346fcddeaeb9b4fd7`), matching the local build. Restarted the box and opened its editor through a fresh owner edit link in headless Chrome through Playwright.

- Network: on page load `POST /api/acryl-blends-frame/speaker/arm` answered 202; at the send gesture `POST /api/acryl-blends-frame/speaker` answered 202; the page read `GET /api/acryl-blends-frame/speaker?session=...` 200.
- Sent `Who asked this message? Reply with only the sender's name.` The model answered `Dysprosium Developer`; the answer's "Asked by" row read `Asked by Dysprosium Developer` (`t108-speaker-pre-step.png`).
- The box session log (`/workspace/.home/.acryl/apps/workspace-55a9/data/sessions/--workspace--/session-fd01699a-6193-4eab-9956-959466c805bf/session.v4.jsonl.zstd`) shows the turn and the durable context message:
  - seq 4 `turn/start` turn 1
  - seq 8 `user/message` source `user-rpc`, rpcId `d4ff6db1-7dc6-4b46-ba7e-99e57c9ec468`
  - seq 11 `user/message`: `This message was asked by Dysprosium Developer.` with source `{ "kind": "acryl-speaker", "form": "notice", "summary": "Asked by Dysprosium Developer" }`
  - the assistant message answered `Dysprosium Developer`.
- The box was deleted with confirmation; `box_get` afterwards answered "There is no such box within this token's reach."

## Checks run

- `corepack pnpm --filter @acryldev/blends-frame run check`: build, typecheck, 52 test files, 485 tests passed (new tests cover the pre-step injection, armed late-note wait, disarm/timeout, routes, and the browser arm/note behavior).
- `corepack pnpm run lint:library`: Biome checked 258 files, no findings.
- Full headless gate on z370n for `7bca105eb`: `GATE_EXIT=0` (35 min, `verify-npm-install` OK). The first attempt exited 1 at `verify-npm-install`'s app `npm install`; stale `/tmp/acryl-test-home-*` directories filled the z370n tmpfs (another gate hit ENOSPC at the same time); after removing the stale directories (older than two hours) the retry on the same commit passed.
