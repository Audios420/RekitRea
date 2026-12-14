# Architecture

```text
Mobile browser
    |
    | HTTPS (rea.rekit.tech)
    v
Nginx reverse proxy
    |
    | loopback only
    v
Node.js Control Center
    |-- static responsive dashboard
    |-- bearer-token protected REST API
    |-- in-memory job status and event feed
    |-- optional server-side OpenRouter check
    |
    | MCP stdio client (spawned child process)
    v
npx rea-agents@7.0.0 mcp
    |
    v
Official REA MCP server
    |-- tools/list: live catalog discovery
    |-- tools/call: actual REA tool execution
    |-- REA Evidence and provider-specific results
    v
VPS workspace / installed analysis providers
```

## Current status

Implemented: responsive dashboard, Node API, stdio MCP client, live REA tool discovery, direct tool invocation, confirmation gate for tools not explicitly marked read-only, in-memory jobs and events, optional OpenRouter connectivity check.

Not yet implemented: conversational agent/planner that uses OpenRouter function calling to orchestrate multi-step REA investigations; file uploads; durable database; cancellation/streaming; multi-user auth; production telemetry; CI deployment to VPS.

## Execution boundary

The REA child process runs under the Node service account and inherits its OS permissions. Keep the service account unprivileged and constrain its accessible workspace. The dashboard exposes only advertised REA MCP tool calls; it does not provide arbitrary shell execution. Treat all non-read-only tools as approval-required, and review the selected tool's schema and arguments.
