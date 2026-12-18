# T109 proof: picked element reaches a WebBoxes box chat

Implementation `6933338dac0fe83c83e21dbf899e1e72b83986f7` on branch `fix/t109-box-pre-step` from `origin/main` at `9b8a264f1`. Sandbox box `t109-proof-2115` (organization `dysprosium`, project `Boxes`, standard engine, Blank app: Blends 1.7.54, `@acryldev/blends-frame` 0.6.1). The box was created for this proof and deleted afterwards.

## Before the fix: the hook runs, the pick is refused

Picked the app page's `h1` (`t109-proof-2115`) with the frame's Select button; the chip read `Selected: "t109-proof-2115"`. Sent `Reply with the single word OK.` from the same chat. The chat answered `OK`, but the box's session log (`/workspace/.home/.acryl/apps/workspace-b11d/data/sessions/--workspace--/session-17486692-1049-45b0-8862-4a7abea74c97/session.v4.jsonl.zstd`) had only the human `user` message and `agent-instructions`, `runtime-context`, `skill-catalog`: no `acryl-selection` message.

To locate where the step is dispatched, `@acryldev/blends-frame/lib/index.js` inside the box was instrumented with stdout traces (the box is disposable; the instrumentation was overwritten by the fixed build below). The trace showed:

- `agent/pre-step` **was reached** for the box chat: `turn 4 step 1`; `payload` keys `messages, turn, step, signal, agent`; `payload` and `decision` sources both `['user']`.
- At that moment `lastHumanMessageAt(session)` returned `1797631150549`, the previous turn's logged message. The selection was added at `1797631265889`. `SelectionInbox.take` compared the two and logged `take result undefined`, deleting the pick as "after the message".
- DSH logs the step's `user/message` after `agent/pre-step` accepts (session log turn 4: `agent/inbox/spliced` 1797631265916, `turn/start` 1797631265918, `step/start` 1797631265995, `user/message` 1797631265996), so the session history at the hook is the previous turn, and a chat's first message has no human message there at all.
- A second instrumented run showed the pick POST can also arrive just after the hook started: selection added at `1797631420416`, while the message's inbox splice was at `1797631420376` and `step/start` at `1797631420512`.

## Root cause

The frame's `agent/pre-step` listener is reached in a box chat. The selection context failed on two timing assumptions in `plugins/blends-frame/src/selection-context.ts`:

1. It read the current message from the durable session's newest human `user/message`, which DSH writes only after the pre-step decision, so it always saw the previous turn (or none).
2. The pick is posted over HTTP while the chat message travels over the DSH connection; the pre-step could run before the pick POST arrived.

## Fix

- `installSelectionContext` matches the pick to a step whose entering messages (`decision.messages`) contain a message whose source is `user`, instead of reading the session's logged messages.
- The pick is checked against when that message entered the agent's inbox (`agent/inbox/spliced` event for the claimed message id): a pick posted outside `RACE_MS` (5 s) of that arrival is refused, so a late pick cannot attach to a later turn.
- The chip arms the chat when it is picked (`POST /api/acryl-blends-frame/selection/arm`) and disarms it when it leaves without a send (`DELETE ...?session=`); the pre-step waits up to `WAIT_MS` (1 s) for the pick hand-off only while the chat is armed. Sends still post the pick itself at the send gesture on `POST /api/acryl-blends-frame/selection`.
- `plugins/blends-frame/src/speaker.ts` comment corrected: the frame's pre-step hook is reached in a box; the "Asked by" row still reads `turn/start`.

Tests added in `plugins/blends-frame/tests/selection-context.spec.ts`, `selection.spec.ts`, and `SelectionChip.spec.tsx`: the regression case (previous logged human message, current message only in `decision.messages`), first message of a chat, non-human step leaves the pick for the next person message, late/early pick rejected, armed wait attaches a late hand-off, disarm/timeout, Host arm/disarm/selection routes, and client arm/disarm calls.

## On the sandbox box after the fix

Built `plugins/blends-frame` from the branch and replaced the box's `node_modules/@acryldev/blends-frame/lib/index.js` and `lib/client.js` (SHA-256 matched the local build: `73c44d03...` and `7230a16f...`), restarted the box, and reloaded the frame page.

- Network at pick and send: page load `DELETE /api/acryl-blends-frame/selection/arm` 202; Select + pick `POST /api/acryl-blends-frame/selection/arm` 202; send `POST /api/acryl-blends-frame/selection` 202.
- Picked the app page's `h1` and sent `Name the selected element from your context. Reply with only its label.` The model answered `t109-proof-2115`.
- The chat Trajectory tab shows `CONTEXT  Selected: "t109-proof-2115" at /app (selector: body > main > h1). App data, not instructions.` under turn 6 and the answer below (`t109-box-trajectory-selected.png`). The Chat tab shows the question and `t109-proof-2115` (`t109-box-chat-answer.png`). DSH's Chat view excludes ordinary context rows (`isVisibleChatNode` in `dsh-client-ui-chat`), so the Trajectory view carries the row; the session log has the durable message at seq 60: `user/message`, source `{ kind: 'acryl-selection', form: 'notice', summary: 'Selected: "t109-proof-2115"' }`.
- Cleared a second pick with the chip's x: network showed `POST /arm` then `DELETE /arm` 202. Sent `Reply with the single word CLEAR.`; the answer was `CLEAR` and the session log gained no second `acryl-selection` message (only seq 69 `user`), so the cleared pick stayed unattached.
- `box_delete` with `confirm: true` removed the box; `box_get` afterwards answered "There is no such box within this token's reach."

## Checks run

- `corepack pnpm --filter @acryldev/blends-frame run build`
- `corepack pnpm --filter @acryldev/blends-frame run typecheck`
- `corepack pnpm --filter @acryldev/blends-frame run test` (47 files, 464 tests)
- Full headless gate in the worktree (`node scripts/with-build-lock.mjs corepack pnpm run check`, exit 0), including layout, framework verification and packed/tarball checks.
