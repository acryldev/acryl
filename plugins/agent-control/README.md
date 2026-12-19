# @acryldev/agent-control

Agent Control (spec 041): a governed, snapshot-and-act interface to ACRYL's own window for the agent, one Cordis plugin for Web and Desktop. Host tools reach the page over @acryldev/door's channel (an event stream down, POST up, same origin); the in-page driver builds accessibility snapshots with short-lived refs, redacts sensitive fields, refuses protected controls, and shows an "agent is driving" indicator with a kill switch

With `online: true` in its row config it also serves the loopback MCP gateway `/api/acryl-agent-control/mcp`, and exposes its URL and per-run secret through the `agentControlMcp` service for sibling plugins (workspace activation writes each terminal agent's MCP config from it). Operator requests must come from a loopback peer with a loopback `Host` matching the local port and the run's secret; a hosted gate's public Host is refused even with the secret.

Part of [ACRYL](https://github.com/acryldev/acryl) (`plugins/agent-control`). `pnpm test` in this folder runs its suite.
