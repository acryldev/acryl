# @acryldev/workspace

ACRYL's first-party workspace shell (spec `040-agentic-multiplexer-ade`): a Projects and Chats left pane, a
tabbed canvas per git worktree with an optional split, and a right panel (Changes, Review, Checks, Files).

**One implementation for Web and Desktop.** The shell (frame, layout, slots) and the workspace live here and are
composed for both surfaces from one declaration in `@acryldev/harness-runtime`'s `coding-capabilities.ts`
(`workspace` and `advanced-shell`, `surfaces: ['desktop', 'web']`). Web always runs the ACRYL shell; Desktop
lets the user pick it or the stock frame. What differs is behind small seams: the platform (`shell/environment.ts`:
Electron marks the page URL, a plain page is `web`), native window chrome metrics (`shell/chrome-metrics.ts`, only
Electron platforms reserve space), and adding a project (`projects/projects-control.ts`: Desktop's window folder
picker on Windows, otherwise the upstream Add workspace flow, which browses the server's folders on Web).
Nothing here may import Electron or a Desktop-only service.

**Hosted apps (WebBoxes.ai).** The Host half serves only where every request is held to the own-page rule: a loopback
Web server, or a Web server that listens beyond loopback (a hosted app's does, so its front can reach it) **and** whose
app has a trusted front, `ACRYL_PUBLIC_ORIGIN` plus `ACRYL_TRUSTED_PROXY`. Then every route and the terminal's socket
answer the front's public address and loopback, and nothing else: the peer must be the front's exact address, the `Host`
the public host, and the `Origin` that same public origin. A server beyond loopback with no front is refused at
activation. The front itself must only pass on a signed-in owner (a terminal is a shell as the person).

## Code layout

Folders are named after the domain concept they own, not after a technical layer (see the engineering
standards in the repository `CLAUDE.md`). Each folder holds its model, its UI and its tests' vocabulary.

```text
src/                     Host half (Node)
  index.ts               builds the services, mounts their routes on the router (one prefix, /api/acryl-workspace), owns their disposal
  private-route.ts       what every route shares: the own-page guard, private headers, body limit, the composed app (privateApi)
  git/                   read-only git and one worktree-creating route: service, route, contract, checks
  files/                 confined browse, read and atomic save of files inside a worktree: service, route, contract
  agents/                known agent catalog, install recipes, activation (instruction pointers, MCP config, box model settings) before a PTY launch
  pty/                   terminal processes: service, route, contract
  client/                Client half (browser)
    index.ts             composition root: wires the panes and tab plugins into the advanced shell
    styles.ts            all CSS of the package
    shell/               the ACRYL frame shared by Web and Desktop: slots, layout state and service, theme, environment
    board/               the Kanban tile: chats by phase (Ready, Running, Done) from the live session list, plus local notes
    docs/                markdown parser and renderer; the read-only, live-updating Doc tab for a real file
    canvas/              the tab canvas: tiles, per-worktree groups, split, persistence
    worktrees/           the shared worktree shell state (selection, status, polling)
    projects/            the Projects left pane and its control
    sessions/            chat sessions: picking, navigating, sending a message to the agent
    terminal/            terminal client and agent launch commands
    git/                 typed client for the git routes
    changes/             right-panel Changes tab
    diff/                unified diff view, line comments, diff parsing
    review/              right-panel Review tab and the comment bookkeeping
    checks/              right-panel Checks tab
    files/               right-panel Files tab and the CodeMirror editor tab (drafts, save, conflict handling)
tests/                   mirrors src/ by domain
```

Rules of thumb: a new feature gets its own domain folder; the Host contract for a feature sits in the same
domain folder as its service and is imported by the Client (one shape, validated at the boundary); nothing
here depends on `apps/`.

## Editor

The editor tab is CodeMirror 6 (MIT). Syntax highlighting for the file's language loads on demand from
`@codemirror/language-data`, which covers the major languages. The Module Loader evaluates a single
`client.js`, so the build inlines those on-demand packs (`inlineDynamicImports` in `tsdown.config.ts`); that
makes `client.js` about 3.3 MB. If size ever matters, replace `language-data` with a curated list of language
packages.

Saving is the only place this package writes user files. The Host confines every path to a git worktree root
(relative, no `..` or `.git` segments, real path inside the worktree), refuses files over 2 MB, writes through a
temp file and rename, and answers 409 when the file changed on disk since it was read.

