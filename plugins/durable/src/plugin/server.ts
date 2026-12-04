// The session server: HTTP and server-sent events over a `Durable`. `sessionHandler` is a plain Web `(Request) => Response`
// function, so any host can serve it (the Host router, a test calling it in process); `listen` serves it on node:http.
//
//   POST /sessions/:id/submit   { requestId?, content, sender?, whenBusy?: queue|steer|reject, wait? }
//   GET  /sessions/:id/watch    SSE: `entry` events (id: entry id) from ?after= or Last-Event-ID, `presence` events
//   GET  /sessions/:id/inbox    queued inputs with their senders
//   POST /sessions/:id/abort    { actor? }  the actor is committed to the transcript first
//   GET  /sessions/:id/entries  ?after=&limit=  committed entries, for a client that polls with a cursor
//   GET  /sessions/:id          status: running, queued, viewers, wake
//
// Identity is asserted by the caller (`sender`, `actor`, `?viewer=`): the box's gateway authenticates people and agents before
// they get here; `token` only keeps anything else off this port.

import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import type { ServerConfig } from "./config.ts";
import { type Actor, type Durable, InvalidSessionId, SessionBusy, type WhenBusy } from "./sessions.ts";
import { WriterLocked } from "./lock.ts";

const MAX_BODY_BYTES = 1_000_000;
const encoder = new TextEncoder();

class HttpError extends Error {
	readonly status: number;
	readonly code: string;
	constructor(status: number, code: string, message: string) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

const json = (status: number, body: unknown): Response =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function readJson(request: Request): Promise<Record<string, unknown>> {
	const declared = Number(request.headers.get("content-length") ?? 0);
	if (declared > MAX_BODY_BYTES) throw new HttpError(413, "too_large", `the body is over ${MAX_BODY_BYTES} bytes`);
	const text = await request.text();
	if (text.length > MAX_BODY_BYTES) throw new HttpError(413, "too_large", `the body is over ${MAX_BODY_BYTES} bytes`);
	if (text.trim() === "") return {};
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		throw new HttpError(400, "bad_json", "the body is not JSON");
	}
	if (typeof body !== "object" || body === null || Array.isArray(body))
		throw new HttpError(400, "bad_body", "the body must be a JSON object");
	return body as Record<string, unknown>;
}

function actorOf(value: unknown, field: string): Actor | undefined {
	if (value === undefined) return undefined;
	const actor = value as Partial<Actor> | null;
	if (typeof actor !== "object" || actor === null || typeof actor.id !== "string" || actor.id === "")
		throw new HttpError(400, "bad_actor", `${field} needs an id`);
	if (actor.name !== undefined && typeof actor.name !== "string") throw new HttpError(400, "bad_actor", `${field}.name must be a string`);
	if (actor.kind !== undefined && actor.kind !== "person" && actor.kind !== "agent")
		throw new HttpError(400, "bad_actor", `${field}.kind is person or agent`);
	return { id: actor.id, ...(actor.name === undefined ? {} : { name: actor.name }), ...(actor.kind === undefined ? {} : { kind: actor.kind }) };
}

function cursorOf(value: string | null | undefined): number {
	if (value === null || value === undefined || value === "") return 0;
	const cursor = Number(value);
	if (!Number.isInteger(cursor) || cursor < 0) throw new HttpError(400, "bad_cursor", "the cursor is an entry id: an integer of 0 or more");
	return cursor;
}

function authorized(request: Request, token: string | undefined): boolean {
	if (token === undefined) return true;
	const given = encoder.encode((request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
	const wanted = encoder.encode(token);
	return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export interface HandlerOptions {
	readonly token?: string;
	/** Comment line on an idle event stream. */
	readonly keepAliveMs?: number;
}

/** The session server as a Web handler. Streams (`watch`) end when the request's signal aborts or the service closes. */
export function sessionHandler(durable: Durable, options: HandlerOptions = {}): (request: Request) => Promise<Response> {
	const keepAliveMs = options.keepAliveMs ?? 15_000;

	async function watch(request: Request, id: string, url: URL): Promise<Response> {
		const after = cursorOf(url.searchParams.get("after") ?? request.headers.get("last-event-id"));
		const viewer = url.searchParams.get("viewer") ?? request.headers.get("x-viewer") ?? `anonymous-${crypto.randomUUID().slice(0, 8)}`;
		const label = url.searchParams.get("label") ?? undefined;
		let controller!: ReadableStreamDefaultController<Uint8Array>;
		let stop = (): void => {};
		let ping: ReturnType<typeof setInterval> | undefined;
		let open = true;
		const finish = (): void => {
			if (!open) return;
			open = false;
			clearInterval(ping);
			stop();
			try {
				controller.close();
			} catch {
				// already closed by the consumer
			}
		};
		const send = (text: string): void => {
			if (open) controller.enqueue(encoder.encode(text));
		};
		const stream = new ReadableStream<Uint8Array>({
			start(c) {
				controller = c;
			},
			cancel() {
				open = false;
				clearInterval(ping);
				stop();
			},
		});
		stop = await durable.watch(
			id,
			{
				entry: (entry) => send(`id: ${Number(entry.id)}\nevent: entry\ndata: ${JSON.stringify(entry)}\n\n`),
				presence: (viewers) => send(`event: presence\ndata: ${JSON.stringify(viewers)}\n\n`),
				end: finish,
			},
			{ after, viewer, ...(label === undefined ? {} : { label }) },
		);
		ping = setInterval(() => send(": ping\n\n"), keepAliveMs);
		request.signal.addEventListener("abort", finish, { once: true });
		if (request.signal.aborted) finish();
		return new Response(stream, {
			headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" },
		});
	}

	async function route(request: Request): Promise<Response> {
		if (!authorized(request, options.token)) throw new HttpError(401, "unauthorized", "a bearer token is required");
		const url = new URL(request.url);
		const match = /^\/sessions\/([^/]+)(?:\/([a-z]+))?\/?$/.exec(url.pathname);
		if (match === null) throw new HttpError(404, "not_found", `no route ${url.pathname}`);
		const id = decodeURIComponent(match[1] as string);
		const action = match[2];
		const method = request.method;
		const allow = (wanted: string): void => {
			if (method !== wanted) throw new HttpError(405, "method_not_allowed", `${action ?? "status"} takes ${wanted}`);
		};
		switch (action) {
			case undefined:
				allow("GET");
				return json(200, await durable.status(id));
			case "submit": {
				allow("POST");
				const body = await readJson(request);
				if (typeof body.content !== "string" || body.content === "") throw new HttpError(400, "bad_content", "content must be a non-empty string");
				if (body.requestId !== undefined && (typeof body.requestId !== "string" || body.requestId === ""))
					throw new HttpError(400, "bad_request_id", "requestId must be a non-empty string");
				if (body.whenBusy !== undefined && !["queue", "steer", "reject"].includes(body.whenBusy as string))
					throw new HttpError(400, "bad_when_busy", "whenBusy is queue, steer or reject");
				const sender = actorOf(body.sender, "sender");
				const result = await durable.submit(id, {
					content: body.content,
					...(body.requestId === undefined ? {} : { requestId: body.requestId as string }),
					...(body.whenBusy === undefined ? {} : { whenBusy: body.whenBusy as WhenBusy }),
					...(sender === undefined ? {} : { sender }),
					wait: body.wait === true,
				});
				return json(body.wait === true ? 200 : 202, result);
			}
			case "abort": {
				allow("POST");
				const body = await readJson(request);
				return json(200, await durable.abort(id, actorOf(body.actor, "actor")));
			}
			case "inbox":
				allow("GET");
				return json(200, { items: await durable.inbox(id) });
			case "entries": {
				allow("GET");
				const limit = Number(url.searchParams.get("limit") ?? 200);
				if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new HttpError(400, "bad_limit", "limit is an integer from 1 to 1000");
				return json(200, { entries: await durable.entries(id, cursorOf(url.searchParams.get("after")), limit) });
			}
			case "watch":
				allow("GET");
				return await watch(request, id, url);
			default:
				throw new HttpError(404, "not_found", `no route ${url.pathname}`);
		}
	}

	return async (request) => {
		try {
			return await route(request);
		} catch (error) {
			if (error instanceof HttpError) return json(error.status, { error: error.code, message: error.message });
			if (error instanceof InvalidSessionId) return json(400, { error: "bad_session_id", message: error.message });
			if (error instanceof WriterLocked)
				return json(409, { error: "writer_locked", message: error.message, ...(error.holder === undefined ? {} : { holder: error.holder }) });
			if (error instanceof SessionBusy) return json(409, { error: "busy", message: error.message });
			return json(500, { error: "internal", message: error instanceof Error ? error.message : String(error) });
		}
	};
}

export interface Listening {
	readonly server: Server;
	readonly address: { readonly host: string; readonly port: number };
	/** Stop listening and end every open connection. */
	close(): Promise<void>;
}

/** Serve `handler` on node:http. A closed client connection aborts the request signal, which ends its event stream. */
export function listen(handler: (request: Request) => Promise<Response>, config: Pick<ServerConfig, "host" | "port">): Promise<Listening> {
	const server = createServer((req, res) => void respond(handler, req, res));
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(config.port, config.host, () => {
			server.off("error", reject);
			const { port } = server.address() as AddressInfo;
			resolve({
				server,
				address: { host: config.host, port },
				close: () =>
					new Promise<void>((done) => {
						server.close(() => done());
						server.closeAllConnections();
					}),
			});
		});
	});
}

async function respond(handler: (request: Request) => Promise<Response>, req: IncomingMessage, res: ServerResponse): Promise<void> {
	const gone = new AbortController();
	res.on("close", () => gone.abort());
	try {
		const hasBody = req.method !== "GET" && req.method !== "HEAD";
		const request = new Request(`http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`, {
			method: req.method ?? "GET",
			headers: req.headers as Record<string, string>,
			signal: gone.signal,
			...(hasBody ? { body: Readable.toWeb(req) as ReadableStream, duplex: "half" } : {}),
		} as RequestInit);
		const response = await handler(request);
		res.writeHead(response.status, Object.fromEntries(response.headers));
		res.flushHeaders();
		if (response.body === null) return void res.end();
		const body = Readable.fromWeb(response.body as import("node:stream/web").ReadableStream);
		res.on("close", () => body.destroy());
		body.on("error", () => res.end());
		body.pipe(res);
	} catch (error) {
		if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
		res.end(JSON.stringify({ error: "internal", message: error instanceof Error ? error.message : String(error) }));
	}
}
