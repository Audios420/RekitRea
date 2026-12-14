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
    |-- static dashboard (public/)
    |-- authenticated REST API (/api/*)
    |-- OpenRouter server-side integration (optional)
    |-- job queue (currently in-memory starter)
    |
    +-- REA runtime adapter (NOT IMPLEMENTED / disabled)
```

## Current status

Implemented: static responsive dashboard, Node HTTP server, health/status endpoints, local in-memory job intake, event feed, optional OpenRouter model list and chat connectivity test.

Not yet implemented: durable database, real REA task execution, REA MCP adapter, streamed task logs, pause/cancel semantics, user management, production telemetry, CI deployment to VPS.

The VPS agent must inspect the actual REA project/runtime and its supported interfaces before implementing the adapter. Do not guess tool names or command protocols.
