# @acryldev/blends 1.7.56

Released 2026-12-18.

- **Continue in the cloud moves a live chat mid-task in ACRYL's own Host (Desktop, ADE, Web, Blends frame).** `@acryldev/cloud-sessions`
  0.1.2 closes a running chat through the Host's `SessionController.close` (the pnpm patch on
  `@deepseek-ai/dsh-api-session-controller` in ACRYL's monorepo), prepares the copy, and reopens the chat on failure or cancel. Released
  Control Center 0.2.40 applies the same DSH patch at npm install as a stopgap; other Blends without the patch keep the exact refusal
  sentence and the cold-chat move.
- **What moved, and why:**
  - `@acryldev/session-move` 0.3.3: real DSH session context injections (`agent-instructions`, `runtime-context`, `skill-catalog`,
    `time-context`, `tmux-context`) stay local; an aborted tool result from closing a running chat (`ABORTED` / `ABORTED_BEFORE_DISPATCH`)
    becomes the synthetic `OUTCOME_UNKNOWN_TEXT` / `NOT_STARTED_TEXT` result so the box does not retry the cut-off call.
  - `@acryldev/cloud-sessions` 0.1.2: the read-only preflight flushes and inspects a running chat when `sessionController.close` exists;
    prepare closes before `prepareMoveToBox` and reopens on failure or cancel; the refusal stays exact where close is absent. Depends on
    `@acryldev/session-move` 0.3.3.
  - `@acryldev/blends` 1.7.56 and `@acryldev/create-blends` 1.7.56: framework and creator releases with `frame/packages.json` pinning
    `@acryldev/cloud-sessions` 0.1.2. Other frame packages unchanged.
