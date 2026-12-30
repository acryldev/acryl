# Reaching an app after the update: who sets what

Apps now refuse requests whose `Host` is not the app's own address, and cross-site browser requests other than a top-level link
or OAuth return. On the app's own machine at `127.0.0.1`, `localhost` or `[::1]` nothing changes. This page says what to set for
every other way an app is reached. Set the variables in the process's environment (a service file, a container, a shell) before
the app starts.

## Your own reverse proxy

Set the public origin and the exact address the app sees the proxy connect from (the proxy's IP, for example `127.0.0.1` on the
same machine):

```sh
ACRYL_PUBLIC_ORIGIN=https://app.example.com ACRYL_TRUSTED_PROXY=127.0.0.1 npm start
```

The proxy must send the public `Host` (`app.example.com`) and, for changes, the page's own `Origin`. Requests the proxy forwards
with another `Host`, or from another peer address, are refused.

## Docker

`docker run -p 3000:3000 ...` reaches the app from Docker's bridge address with `Host: localhost:3000`. List the exact name and
port visitors type:

```sh
docker run -p 3000:3000 -e ACRYL_ALLOWED_HOSTS=localhost:3000,127.0.0.1:3000 ...
```

`ACRYL_ALLOWED_HOSTS` takes comma-separated exact `name:port` entries, never a wildcard. A `:443` entry also matches a browser's
`Host` without the port (and requires `https` for a change); `:80` likewise for `http`. The `agent` template's `Dockerfile`
already sets `ACRYL_ALLOWED_HOSTS=localhost:3100,127.0.0.1:3100` for its published port.

## LAN or private network

List each name and port people use, for example:

```sh
ACRYL_ALLOWED_HOSTS=mybox.local:3000,192.168.1.20:3000 npm start
```

The entries are exact: a name or address and a port, no range and no wildcard.

## Embedding an app in another site

An app's pages in a frame on another site are cross-site frames and are refused. If it is intended, opt those routes out where
the app is mounted; the reason is required:

```ts
router.route('/', app, { open: [{ method: 'GET', path: '/embed', reason: 'embedded on partner.example' }] })
```

## A public API called from another site with CORS

Browser calls from another site are refused unless the method and path are opted out, and the preflight `OPTIONS` passes only
when the requested method and path are open. Add the opt-out with its reason and keep the route's CORS response headers:

```ts
router.route('/', app, { open: [{ method: 'POST', path: '/api/tickets', reason: 'partner site creates tickets' }] })
```

## Webhooks

Nothing to do. A webhook is a server-to-server request with no `Origin`; once it reaches the app under an accepted `Host` (its
own address, your reverse proxy's public origin, or an entry in `ACRYL_ALLOWED_HOSTS`), its `POST` is accepted. Only declare an
`open` route if the webhook is addressed to a `Host` the app otherwise refuses.

## Hosted boxes and platforms

Nothing to do when the host sets `ACRYL_PUBLIC_ORIGIN` and `ACRYL_TRUSTED_PROXY` (WebBoxes boxes and published copies do). The
app accepts its public `Host` from those exact proxies, and the proxies' own direct calls with a loopback `Host` or the box's own
local address on the real local port. Without the two variables the app refuses every non-loopback request.
