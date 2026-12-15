# __APP_NAME__

An app that builds itself: a Cordis app on the ACRYL framework with the ACRYL frame around it, where the chat in the frame's right panel
writes new plugins into the running app for you. TypeScript, run by Node with no build step. Every part is a Cordis plugin.

```sh
npm install
npm run dev        # the frame at its printed URL: the app in the canvas, the chat on the right
npm start          # the app alone, without the frame
npm test
npm run check      # type-check
```

## The agent

The chat is the ACRYL frame's own (`npm run dev`). Connect a model once in **Settings > Models** (for example a DeepSeek API key); the
same chat is the one ACRYL IDE uses. Ask for a feature and the chat writes a plugin into `plugins/`, installs it live, and the running app
starts it. The app gives the chat its own tools (`plugins/agent-tools`):

- `list_plugins` - the plugins installed in this app with their state, and folders not installed yet.
- `read_plugin` - read a file of a plugin (`{ name, file? }`).
- `write_plugin` - write files of a plugin under `plugins/` (`{ name, files: { "index.ts": "..." } }`).
- `install_plugin` - install or update a plugin from its folder, live, with rollback when it fails.
- `remove_plugin` - remove a plugin from the running app, optionally deleting its folder.
- `package_plugin` - turn a plugin into a standalone package other apps can pull.

The door (`plugins/door`) also gives the chat its tools for the open app page: `door_look`, `door_act`, `door_frame` and the plugin verbs
(the same verbs as `.acryl/bin/acryl look`, `act`, `frame`, `plugin`). A plugin is a folder `plugins/<name>/` with an `index.ts` exporting
`name`, `inject` and `apply(ctx)`, and its row in `blend.yaml` when it is part of the app itself (`- id: <name>` / `name: <name>`).
`plugins/extensions` loads the folders of `plugins/` while the app runs; a broken update brings the previous version back.

The frame is the development surface. `npm start` serves the app page and its API alone: there is no chat and no `tools` registry there, so
the `agent-tools` row waits (PENDING) and leaves the app running. Production (`NODE_ENV=production`) starts with the app's plugins read-only;
nothing can be installed or changed while it runs.

## The files

- `src/main.ts` chooses where the app lives (the `@acryldev/instance` package) and starts it.
- `blend.yaml` is the app as data: which plugins it mounts, in what order, with what config and parameters. Switch one off with
  `disabled: true`. `npm run lock` writes `blend.lock.json`: the manifest's digest and a digest of every plugin folder, so a diff of the
  lock shows what changed.
- `src/app.ts` holds the registry of plugins the code provides, and mounts the manifest's rows.
- `src/routes.ts` is the app's own page: the first screen, `GET /health` and the `/about` page.
- `plugins/` holds the plugins copied from the ACRYLBLENDS library (they are yours now; edit them freely) and the app's own
  `plugins/agent-tools`. Add more with `acrylblends add <plugin>`.
- `src/frame.ts` and `frame/app-plugins.mjs` mount the app inside the ACRYL frame at `/app`.

The router API is documented at https://acrylblends.github.io/docs/framework/the-acryl-framework and in `docs/framework`.

`npm run save -- "message"` commits the app with git (and pushes when it has a remote). It refuses a file that looks like it holds a secret,
and refuses to push a private app (anything but `visibility: public` in `blend.yaml`) to a public remote.

Set `ACRYLBLENDS_HOME` to keep data elsewhere, and `ACRYLBLENDS_PORT` to choose the first port tried.
