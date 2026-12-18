# @acryldev/blends 1.7.51

Released 2026-12-15.

- **A page whose channel the Host refuses stops asking.** `@acryldev/door` 0.1.3: a stream that closes before it ever opened is asked once for its
  status; 401 or 403 (the person lost access to the box) ends the channel with one plain warning instead of retrying every 10 s, and the WebSocket
  fallback message no longer calls a refusal a routing problem.
- **A hosted frame says where it runs.** `@acryldev/blends-frame` 0.5.1: the left panel's foot reads "Running at <host>" off loopback, and
  "Running locally · port <n>" on this machine.
- **No all-clear toast.** The frame mounts `skill-mcp-manager` 1.3.3: a session check that found nothing says nothing.
