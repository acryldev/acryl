# @acryldev/blends 1.7.49

Released 2026-12-14.

- **An attached agent may show its session, read-only (WebBoxes spec 039 step 6, level 2).** `@acryldev/blends-frame` 0.4.0: the frame takes an
  attached agent's turns (`POST /api/acryl-blends-frame/presence/session`) and holds the newest 200 or 512 KiB per agent in memory, for its person
  and people at box level 2 (Prompt) or more (`GET` the same path); Watch is refused. They go when the agent leaves, stops sharing or stops beating.
  Sent by `acryl attach --share session` (`@acryldev/session-move` 0.2.0).
