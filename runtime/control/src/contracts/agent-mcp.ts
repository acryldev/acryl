/** The loopback MCP endpoint ACRYL's agent-control gateway offers terminal agents, with the run's bearer secret. */
export interface AgentControlMcpAccess {
  /** The full loopback URL, e.g. `http://127.0.0.1:<port>/api/acryl-agent-control/mcp`. */
  readonly url: string
  /** This run's gateway secret, sent as `Authorization: Bearer <secret>`. */
  readonly secret: string
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Present while the online agent-control gateway runs; consumed by the workspace when it activates an agent. */
    agentControlMcp?: AgentControlMcpAccess
  }
}
