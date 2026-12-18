
## This app (agent)

An app that builds itself. The ACRYL frame around it (`npm run dev`) carries the chat in its right panel (DSH's chat, the same one ACRYL IDE
uses; connect a model once in Settings > Models, not with environment variables); the app has no agent surface of its own.

**The app's own agent tools** are `plugins/agent-tools/index.ts`, mounted by the `agent-tools` row. The plugin injects `tools` (DSH's tool
registry, part of the frame host) and `extensions`, and registers `defineTool` definitions with `ctx.tools.register`: `list_plugins`,
`read_plugin`, `write_plugin`, `install_plugin`, `remove_plugin` and `package_plugin`. The chat calls them to write a plugin into `plugins/`
and install it live, with rollback when it fails; writes stay inside `plugins/`. A build with no `tools` service (the app on its own server,
`npm start`) leaves the `agent-tools` row PENDING, which is expected.

**The door** (`plugins/door`, the `acryl-door` row) gives the chat `door_look`, `door_act`, `door_frame` and the plugin verbs, and gives you
`.acryl/bin/acryl look | act | frame | plugin ...` in this folder. The frame's Select button picks elements of the app page for the chat.

**A plugin someone builds while the app runs** is a folder `plugins/<name>/` with an `index.ts` exporting `name`, `inject` and `apply(ctx)`
(and an optional `check(ctx)`); `plugins/extensions` loads it again at every start. Add a row to `blend.yaml` (`- id: <name>` / `name: <name>`;
`src/app.ts` finds the folder by that name) only when the plugin is part of the app itself. A plugin registers a widget on the first
screen with `inject: ['home']` and `ctx.effect(() => ctx.home.widget({ id, title, render }))`; the `sandbox` row provides the sandbox service
that tool packages built by `extensions` inject.

**In the frame's Build and Preview views**, the canvas shows the app at `/app`; the old right-hand "Agent" panel is gone and must not be added
back. The app's own page and API answer at `/` on its own server (`npm start`) and at `/app` in the frame, through `src/frame.ts` and
`frame/app-plugins.mjs`.

**Production.** `npm start` and `NODE_ENV=production` serve the app alone: no frame, no chat, no `tools` service; `plugins/extensions`
starts the app's plugins read-only. The frame is the development surface.
