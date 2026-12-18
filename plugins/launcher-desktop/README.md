# @acryldev/launcher-desktop

The **ACRYL screen**: the first screen of the desktop app (and of the Web app), the Control Center design of spec 050
(`specs/050-acryl-launcher/design/control-center.html`). Every app made with ACRYL on this machine in one list, with its surface
(Web, Desktop, CLI (TUI), the last greyed out as "coming"), and New app, Add a folder, Start, Stop and Remove from list.

- **Host** (`src/index.ts`, `src/service.ts`, `src/route.ts`, `src/runner.ts`): the list is `<appInstance.home>/apps.json`
  (`acryl-launcher`, the file `acryl apps` and the terminal read). Starting an app runs `npm run dev` in its folder, making one runs
  `npx -y acryl new <name> <starter>`, both with the machine's Node and npm and the saved model key (`acryl model`). Every process it
  started stops when the plugin unloads. Routes: `/api/acryl-launcher/{state,health,add,remove,new,start,stop}`.
- **Node** (`src/node.ts`, `@acryldev/launcher-desktop/node`): the same service wired to this machine (`createNodeLauncher(home)`), with
  `readBlends`, `webboxesDeployUrl` and `webboxesDeployBlendUrl` (the shared WebBoxes.ai link builders in `src/webboxes.ts`, which the window and the
  terminal Control Center both use). The Host plugin uses it, and so does the terminal Control Center (`acryl`, distribution/acryl-npm-launcher/tui), so
  the window, the browser and the terminal run one implementation.
- **Client** (`src/client/`): one entry in the frame's `shell.overlay` seat, a full-window layer over the workspace. "ACRYL ADE" in
  its list closes it; the small ACRYL button reopens it.
- **Links from the OS (T111)**: `POST /api/acryl-launcher/link { url }` takes an `acryl://blend/<registry id>` link from the desktop
  shell (`src/link.ts` parses the exact shape; the id must be in the registry catalog). A valid link becomes the pending request the
  screen shows for confirmation ("Make it"; a Community Blend also needs the "I trust this source" tick); anything else becomes a
  refusal it shows. `POST /api/acryl-launcher/link/ack { nonce }` clears it; more than 5 links in 10 s are ignored (429). Nothing is
  installed until the person presses Make it.

Not built yet (shown disabled with "coming", or as a sentence): Open folder, Keep and Discard for agent apps. The design, the boundaries and the reasons:
spec 050, "Desktop face".
