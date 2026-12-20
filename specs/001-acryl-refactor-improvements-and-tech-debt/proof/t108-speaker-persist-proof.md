# T108 proof: speaker arm expiry and names across a Host restart

Implementation `2bc880cfab6add8fae112f9a336036fb3b62a43e` on branch `fix/t108-speaker-review-persist` from `origin/main` at `857c29b98`. Sandbox box `t108-speaker3-0235` (id `2925aec7-ec66-4bb8-bfc8-8ddaee8a97d9`, organization `dysprosium`, project `Boxes`, standard engine, Blank app: ACRYL Blends 1.7.60). The box was created for this proof and deleted afterwards.

## What changed

- `TurnSpeakers.speakerFor` reads its wait deadline from the injected `now()` instead of `Date.now()`, so tests with an injected clock and the class agree on time.
- Speaker arms are per page presence tab and expire after 60 s (`SPEAKER_ARM_TTL_MS`). A named page re-arms every 30 s (`SPEAKER_ARM_REARM_MS`) with `POST /api/acryl-blends-frame/speaker/arm` `{ session, tab }`; leaving sends `DELETE ...?session=&tab=`. A page that crashes without `DELETE` therefore stops holding unnoted turns after at most 60 s.
- Speaker names are saved in the frame's existing state file (`<app home>/frame/branch-chats.json`, `speakers` map session -> turn -> name, at most 500 turns per chat) through `BranchChatsStore.saveSpeaker`/`speakerNames`; no new store. `GET /api/acryl-blends-frame/speaker?session=` hydrates the persisted names before answering, so "Asked by" and the agent's speaker context survive a Host restart.

## On the sandbox box

Built `plugins/blends-frame` from the implementation and replaced the box's `node_modules/@acryldev/blends-frame/lib/index.js` (223,846 bytes, sha256 `b4031ba091bb7ce011c27916991b832196120cb4376cfa3b8dde7cdc3c12f318`) and `lib/client.js` (260,964 bytes, sha256 `c18e4dd5856a8841f4577e80b604ed8aea5f0de3759f1d20448691232ef10bcd`), matching the local build. Restarted the box and opened its editor through a fresh owner edit link in headless Chrome through Playwright.

- Before the restart: the page loaded `POST /api/acryl-blends-frame/speaker/arm` with `{ session, tab }` (202); the send gesture posted `POST /api/acryl-blends-frame/speaker` (202); the model answered `Dysprosium Developer` to `Who asked this message? Reply with only the sender's name.` and the answer showed `Asked by Dysprosium Developer`.
- The box's frame state file (`/workspace/.home/.acryl/apps/workspace-588d/data/frame/branch-chats.json`) then held `"speakers":{"session-4fbe530c-df83-44cd-8395-fd36973ae80c":{"1":"Dysprosium Developer"}}`.
- After `box_restart` and a fresh page load, the page showed `Asked by Dysprosium Developer` on the pre-restart answer before any new message (the GET loaded the persisted name). A second prompt after the restart produced another `Dysprosium Developer` answer with `Asked by Dysprosium Developer`; the state file then held turns 1 and 2, and the session log has two `acryl-speaker` context messages (seq 11 and seq 25) with `{ kind: 'acryl-speaker', form: 'notice', summary: 'Asked by Dysprosium Developer' }`.
- Screenshot of the two turns after the restart: `t108-speaker-persist.png`. The box was deleted with confirmation; `box_get` afterwards answers "There is no such box within this token's reach."

## Checks run

- `corepack pnpm --filter @acryldev/blends-frame run check`: build, typecheck, 52 test files, 490 tests passed (new tests cover arm expiry per tab and heartbeat re-arm, injected-clock wait deadline, persistence in the frame state file across a fresh `TurnSpeakers`, hydrate/report failure, state-file parsing and malformed entries).
- `corepack pnpm run lint:library`: Biome checked 258 files, no findings.
- Full headless gate on z370n for `2bc880cfa`: `GATE_EXIT=0` (34 min, `verify-npm-install` OK).
