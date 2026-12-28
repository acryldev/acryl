# Spec 058: ACRYL CORE - the framework without a built-in agent

Status: in progress, written 2026-12-28. The app itself works today and the first example is in the registry; the box on webboxes.ai, remote MCP and the
npm release that reads the mark are open. Tasks and their state: [tasks.md](tasks.md).

## The owner's words (2026-12-28)

> our idea that we make it a full agentic framework, agentic ready, that drops the built-in agent stacks, drops heavy overhead and only keeps the framework
> itself, the cordis plugin system, full compatibility with webboxes.ai and cordis plugin system and blends registry (maybe we will mark such boxes as
> ACRYL CORE) and they are drivable by external coding agents of creators/users, driving via MCP or else how, so that it becomes real framework with value,
> without taking our convention choices when we bake into them DeepSeek Harness chat and PTYs and tooling of our choice. that leaves the pure core essence of
> the project for agentic era

> also please create version of any Blend in Registry as example with ACRYL CORE and mark it as ACRYL CORE

## What it is

One framework, two editions of an app.

| | ACRYL CORE | Full |
|---|---|---|
| Framework, Cordis plugins, `blend.yaml`, registry | yes | yes |
| Install a plugin into the running app | yes | yes |
| The door: look at the app, act in it, add plugins (command and MCP) | yes | yes |
| Built-in chat, agent engine, terminals, model choice | no | yes |
| The frame around the app, desktop window | no | yes |
| Who drives it | the person's own coding agent | the built-in agents, or the person's own |

CORE is not a second framework and not a fork: the same source, the same plugins, the same registry. A CORE app becomes a full one by adding the frame.

## Measured, 2026-12-28

Blank app of `@acryldev/create-blends` 1.7.63 on one Linux server (Node 24.14), one run each:

| | CORE | Full |
|---|---:|---:|
| Made and installed | 5 s | 95 s |
| `node_modules` | 42 MB | 799 MB |
| Installed packages | 19 | 739 |
| Packages of the agent engine | 0 (only Cordis, schemastery and cosmokit) | 332 `@deepseek-ai/*`, those three included |
| First answer after start | 1.1 s | 2.3 s |
| Memory about 8 s after start | 153 MB (167 MB in dev mode, with the file watcher) | 308 MB |

**An outside agent can do the whole job.** Claude Code with the Haiku model got only file tools and the running CORE app's MCP address, no shell. In 52 seconds
it wrote a plugin, installed it into the running app, opened the new page and read the result back
([picture](proof/2026-12-28-outside-agent-page.png)). Nothing in the app is specific to that agent.

## What stands in the way, found by trying

1. **Making a CORE app of a registry Blend gave versions npm refuses** (`ERESOLVE`): the entry pins Cordis 4.0.4 and the added `@acryldev/blends` wants
   4.2.1. The full path hides it, because it upgrades the app first. The new example has aligned pins; older entries still fail with `--bare`.
2. **A registry Blend always gets the frame** unless the person knows `--bare`. The entry must say it itself.
3. **The door is reachable on the same computer only, and off in production.** Right as a default, but an agent elsewhere cannot drive the app.
4. **webboxes.ai has no CORE box**: its image holds the frame, and it starts, checks and shows every app as a framed one.
5. **The door still offers frame, window and menu verbs in a CORE app**, where they can only fail: 8 of 19 tools.
6. **A plugin that imports the framework by a relative path is refused at install** with a message that does not say to use the package name
   (`@acryldev/blends`). An outside agent makes this mistake easily; the app's `AGENTS.md` says it, the refusal should too.
7. `look` and `act` need the app's page open in a browser. An agent on a server needs one opened for it.
8. The generated app still holds the framework as copied source in `plugins/`; there is no `@acryldev/core` package to depend on.

## Decisions

- **D1. The name is ACRYL CORE and the mark is `"edition": "core"`** in a Blend's `acryl.template.json`. No mark means the full edition. The registry index
  carries it as `edition`, the stores show an ACRYL CORE label, and `create-blends` leaves the frame out (`--desktop` adds it on request).
- **D2. A CORE Blend is its own entry for now** (`acrylblends.small-crm-core` beside `acrylblends.small-crm`). One Blend with both editions is spec 049 T037
  (`profiles` in the Blend format); when it lands, `edition` becomes what the resolver writes for the chosen profile, and the separate entry goes away.
- **D3. The door stays closed to the network.** An agent elsewhere goes through a gate that already knows who it is. On webboxes.ai that gate is its MCP
  server: it checks the person, the box and the role, and passes the call on to the door inside the box. The door's own secret never leaves the box.
- **D4. No store offers a start button that would put a CORE app in the frame.** Until a CORE box exists, webboxes.ai leaves CORE entries out of its list.
- **D5. CORE holds no opinion**: no chosen model, agent engine, terminal or chat. Anything of that kind is a plugin a person adds.
  `pnpm run verify:core-boundary` keeps it so.

For the owner to decide later: whether `@acryldev/core` becomes a package apps depend on (recommended by the owner's note of 2026-11-11 in spec 049), and what
a CORE box costs on webboxes.ai.

## Done means

A person runs one command, gets a CORE app in seconds, points their own agent at it and builds on it; the same app runs as an ACRYL CORE box on webboxes.ai,
where the same agent drives it over MCP with that person's rights, and a business can be given the result. Each is shown once with a real agent.

## Where the rest is written

| Spec | What it holds for CORE |
|---|---|
| [046](../046-microframework-to-rewrite-all-via-cordis-plugins-as-acryl-framework/) | "The framework assumes no built-in agent"; drivers as plugins |
| [049](../049-framework-architecture/) | `acryl-namespace.md` (names), `vision-simplification.md` (two editions), T033 the boundary check (done), T034, T035, T037, T038 |
| [033](../033-acryl-blends-runtime-contract/) | what a Blend may rely on at run time |
| [044](../044-extension-persistence-and-registries/), [053](../053-cordis-plugin-catalog/) | installing plugins into a running app; the plugin catalog |
| [051](../051-acryl-monorepo/) | which package may depend on which |
| [055](../055-acryl-publish-share-git-history-deploy/) | publishing, sharing and deploying an app |
| webboxes.ai (private repository) specs 028, 038, 039 | bring your own agent, the agent bridge, boxes hosted anywhere |
