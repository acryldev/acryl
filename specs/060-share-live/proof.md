# 060 Share live - slice 1 proof (Small CRM, framed and CORE)

Run 2026-12-30 in a throwaway home on this Mac, with the branch's framework sources copied into a scratch copy of the registry's
Small CRM 0.1.3 (`acryl new ... --from acrylblends.small-crm`). The scratch copy adds one proof-only app-owned plugin (`share-proof`) that
calls `ctx.sharedApp.start({ port })` (the product service never starts by itself), wraps the CRM's write methods to publish an app-owned SSE
change stream, and adds app-owned `/__share_proof/who`, `/proxy`, `/ws` and `/registry` routes. Small CRM 0.1.3 itself has no live updates;
its pages are server-rendered and its writes are ordinary route posts.

Raw output: [proof.log](proof.log). Both runs passed every check:

- **CORE** (standalone `src/main.ts`, door on): visitor opens `/pipeline`, adds a contact (303) and sees it in the contacts page; the owner adds
  a contact on the normal port and the visitor's app-owned event stream receives the change live (1 -> 2); `currentPerson()` is
  `{ name: 'Visitor', level: 0, visitor: true }`; `x-webbox-level` and `x-forwarded-host` are dropped; Host is preserved; the shared port
  returned 404 for all 26 framework router routes the running Host had registered; app-owned WebSocket echoes on the shared port; hostile paths
  (`//__webbox/levels`, `/./__webbox/levels`, `/%2e%2e/__webbox/levels`, absolute-form `http://evil.example/__webbox/levels`, spoofed Host and
  forwarded headers, `/api/acryl-door/page.js`, `/api/state/secret.key`) are 404; the app-owned proxy path answers.
- **Framed** (`scripts/ide-host.mjs`, NODE_ENV=production): same visitor flow at `/pipeline` and `/app/pipeline`; same live owner-side change;
  same visitor identity and dropped headers; the shared port returned 404 (or mapped only to an app-owned answer for `/` and `/app`) for all 334
  framework router routes and 36 framework raw routes/upgrades the running Host had registered; app-owned WebSocket echoes; hostile paths and
  upgrades refused; the app-owned proxy path answers.

## Second run (review round 2, 2026-12-30)

- **Browser walk** (headless Chrome, raw log [browser-proof.log](browser-proof.log)) on two apps in throwaway homes with public origins
  `http://todo.test:<port>` and `http://crm.test:<port>` mapped to 127.0.0.1: on the **todo template** (CORE) the visitor opens the page, adds a
  todo through the form, and the owner adding a todo on the normal port arrives live in the visitor page; on **Small CRM** (CORE, proof-only app
  wrap follows the app's SSE stream) the visitor opens the pipeline, navigates to contacts, adds a contact through the form, and an owner-side
  contact arrives live and reloads the page.
- **Server proof rerun** (origin `https://small-crm.webboxes.ai`, raw log [proof.log](proof.log)): framed and CORE pass again; 26 framework router
  routes (CORE, door on) and 334 framework router routes + 36 raw routes/upgrades (framed) are 404/refused on the shared port; app-owned routes,
  WebSocket and proxy answer; hostile paths and spoofed Host/forwarded headers stay 404; Host reaches the app as `small-crm.webboxes.ai`.
