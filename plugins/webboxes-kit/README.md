# @acryldev/webboxes-kit

The WebBoxes.ai platform kit for Blends. Five calls, so a Blend writes no protocol code:

```ts
import { createServer } from 'node:http'
import { createKit, nodeHandler } from '@acryldev/webboxes-kit'

const kit = createKit()                                            // the platform in a box, the local provider on a laptop
kit.boxes.offer('crm.deals.list', (input, caller) => ({ deals: [] })) // answer an operation this Blend declares
kit.events.on('bill.arrived', async (event) => { await record(event.id, event.data) }) // receive an event it wants
const serve = nodeHandler(kit)
createServer(async (req, res) => { if (!(await serve(req, res))) res.end('my app') }).listen(Number(process.env.PORT))

await kit.boxes.call('accounting', 'accounting.expense.add', { amount: 12 }) // call another box's operation
await kit.events.publish('deal.won', { id: 'd1' })                            // tell the other boxes
const reply = await kit.agents.ask('accounting', 'Add a field for the deal number') // ask another box's agent
// in a request handler (a fetch Request, or pass request.headers.get('webboxes-person-proof') directly)
if (!(await kit.permissions.may(request, 'box.edit'))) return new Response('Not allowed', { status: 403 })
```

| Call | What it does |
|---|---|
| `boxes.call(box, operation, input?, options?)` | An MCP `tools/call` at the target box's broker endpoint. `box` is an id or a name (a name is looked up among the boxes this box may reach). Resolves the operation's answer. |
| `events.publish(type, data?, options?)` | Publishes an event the box declares in `spec.offers.events`. Resolves `{ attempted }`. |
| `events.on(type, handler)` | Receives an event the box declares in `spec.wants.events`. Returns a function that stops listening. |
| `agents.ask(box, message, options?)` | An A2A `message/send` to the other box's agent; waits for its answer (looks at a long task again until `timeoutMs`, default 120 s). Resolves `{ taskId, state, text }`. |
| `permissions.may(requestOrProof, permission)` | Asks the platform whether the person signed in on this request may do `box.view`, `box.edit`, `box.deploy` or `box.admin`. Resolves `true` or `false`. |

## What a person may do

`permissions.may(request, 'box.edit')` reads the `webboxes-person-proof` header of a fetch `Request` (or takes that header's value directly as a string) and asks the platform at `POST {WEBBOXES_BROKER_URL}/{WEBBOX_ID}/permission` with `{ proof, permission }` and the box credential. The platform checks the person's access to this box at that moment. The kit never builds, verifies or logs the proof; it only hands the opaque header back.

It fails closed: `false` when there is no proof, on any non-200 answer (including 400, 401 and 429), on a malformed body, a network error, or the short one-second timeout. Answers are not cached, so a member removed or lowered a second ago is refused at once. On a laptop the local provider answers `true`: the one local user may do everything.

Every call takes `{ signal, timeoutMs }` (default 30 s). Every failure is a `KitError` with a `code` (`refused`, `not_found`, `bad_input`,
`unauthorized`, `rate_limited`, `unavailable`, `failed`, `timeout`, `aborted`), a message in plain words ("No rule lets this box call
accounting.expense.add. Ask a project admin to approve it.") and, when the platform said more, its own sentence in `detail`.

## What the Blend serves

The platform reaches a box with plain HTTP POSTs. `kit.handle(request)` (a Web `Request` in, a `Response` or `null` out) or
`nodeHandler(kit)` (for `node:http`) serves them; any other path is the Blend's own.

- Operations: `POST /operations/<name>`, the manifest's default path, so an operation needs only its name in `spec.offers.operations`.
  An app mounted under a prefix (ACRYL's frame serves it at `/app`, so the platform calls `/app/operations/<name>`) is accepted at
  `<mount>/operations/<name>` too: the kit reads the mount prefix from the request path rather than hard-coding `/app`, and verifies a
  signed call against the full request path or the operation path without the mount. The handler gets the input and who the call is for
  (`{ org, box, person, rule, traceparent }`, FR-008). On the platform provider the kit verifies the broker's call signature
  (`webboxes-signature`, `webboxes-timestamp`, `webboxes-call-id`, key derived from `WEBBOXES_WEBHOOK_SECRET`) before the handler runs,
  and answers every refused call with one generic 401 and the same body. For this release, `WEBBOXES_ALLOW_UNSIGNED_CALLS=1` accepts a
  call with none of the three signature headers (the envelope read from the headers); a partly present or wrong signature is still
  refused. The local provider has no signatures and answers the envelope as before.
- Events: `POST /webboxes/events` (also accepted under the app's mount prefix, such as `/app/webboxes/events`). Declare it once in the
  manifest: `spec.wants.events: [{ type: bill.arrived, path: /webboxes/events }]`. The kit checks the Standard Webhooks signature with
  `WEBBOXES_WEBHOOK_SECRET` and runs the handler registered for the event's type. Delivery is at least once: a handler that throws is
  retried by the platform, so ignore an `event.id` already seen. An event type nobody called `events.on` for answers 404.

## Providers

`createKit()` chooses from the environment, so the same Blend code runs in both places (SC-004):

- **Platform**, when `WEBBOXES_BROKER_URL` and `WEBBOXES_BOX_TOKEN` are set (a box is given them, `WEBBOX_ID`, and
  `WEBBOXES_WEBHOOK_SECRET`). The platform's rules decide; the kit only carries the calls.
- **Local**, otherwise: "the one local user may do everything". Set `WEBBOXES_BOX_NAME` (this box's name) and `PORT` (or
  `WEBBOXES_APP_URL`). Every local box writes one small JSON file into one shared folder (`WEBBOXES_LOCAL_DIR`, default
  `<tmp>/webboxes-local`) and calls the others' HTTP servers directly, on the same routes. No rules, no signatures, no hub process, so use it
  on a laptop only. `createKit({ local: { agent } })` gives a box the stand-in for its agent that `agents.ask` reaches locally at
  `/webboxes/agent`; the platform provider answers that path 404 because its broker reaches agents over A2A.

Not in this first slice: a Cordis provider row (`inject: ['webboxes']`), publishing to npm, and custom permissions declared in
`blend.yaml` (ask with the four built-in permissions above until those come).
