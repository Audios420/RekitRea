# REA Control Center

A mobile-friendly dashboard and authenticated API for operating the official REA MCP server on a Linux VPS.

## REA Control Center 2.0

The target architecture and complete staged delivery scope are documented in [docs/ARCHITECTURE-2.0.md](docs/ARCHITECTURE-2.0.md) and [docs/IMPLEMENTATION-ROADMAP.md](docs/IMPLEMENTATION-ROADMAP.md). The first hardening pass isolates the REA MCP subprocess environment and fixes static-file path containment. The remaining roadmap items are planned, not yet live.

## Current implementation

- Dark engineering overview inspired by the supplied SentinelOps layout.
- Live dashboard health, KPI cards, activity feed, and analysis job history.
- Node.js API with a persistent stdio MCP client that launches the official `rea-agents` package.
- Live discovery of the REA MCP tool catalog and generic tool invocation.
- Durable SQLite job, event, approval, and audit storage.
- One-time server-side approvals bound to exact tool arguments; JSON Schema 2020-12 validation.
- Sequential job execution with restart recovery (running jobs become interrupted, never silently replayed).
- OpenRouter model listing and connectivity check.
- OpenRouter Investigation Director creates bounded plans and continues investigations with sequential tool proposals grounded in the live REA catalog.\n- Model-proposed REA operations are schema-validated, persisted with the conversation, and require a fresh exact-arguments approval before execution.\n- Durable investigation messages, steps, usage totals, and replayable progress events are stored in SQLite; the dashboard streams progress over authenticated SSE.\n- Provider-reported request cost is tracked as USD-denominated OpenRouter usage; missing cost data blocks further model turns, and reaching the configured budget stops subsequent turns.
- Ubuntu 24.04, systemd, Nginx, and GitHub deployment instructions.
- GitHub Actions syntax validation.

## Important behavior

The dashboard now invokes real advertised REA MCP tools. It does not invent a separate REA REST API. Select a tool, provide its JSON arguments, review the tool description, and submit it. Targets must already be accessible to the REA service account on the VPS.

REA is an agent-facing toolkit: complex investigations normally involve an agent making a sequence of tool calls and interpreting returned Evidence. The Investigation Director can continue a model-guided investigation, but model tool calls are proposals only. Each proposed REA operation must be reviewed and approved against its exact arguments before execution. Progress is persisted and streamed; this is not token-by-token model output. A request already in flight may finish above the configured usage budget; the budget stops later model turns rather than guaranteeing a hard per-request spend ceiling. OpenRouter reports request cost in credits within a USD-denominated credit system. Credit-purchase fees and payment-processing charges are separate from inference usage and are not included in the dashboard budget. The system does not yet upload files or cancel a running provider operation.

REA's own platform and provider requirements apply. Consult the official [installation guide](https://github.com/morluto/rea/blob/main/docs/getting-started/installation.md) and [MCP contracts](https://github.com/morluto/rea/blob/main/docs/reference/mcp-contracts.md).

## Requirements

- Node.js 22.23.4+ (22.x), 24.22.1+ (24.x), or 26.12.1+ as required by current REA documentation.
- npm and `ps` (procps on Ubuntu).
- Linux provider dependencies only for the analysis types you intend to use.

## Local development

```bash
cp .env.example .env
npm install
npm start
```

Open http://localhost:3000. Set a strong `DASHBOARD_TOKEN` before exposing the service.

## Configuration

See [.env.example](.env.example), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), and [docs/SECURITY.md](docs/SECURITY.md).

## GitHub deployment flow

Push dashboard/backend changes to a feature branch, open a pull request, let Actions validate it, then merge to `main`. The VPS agent should deploy only reviewed commits from `main`, retain the previous release for rollback, and never copy secrets into Git.

## Security

- Keep `DASHBOARD_TOKEN`, `OPENROUTER_API_KEY`, and any provider credentials in the VPS environment, not Git.
- Put the service behind HTTPS (Nginx + Let's Encrypt).
- Restrict inbound access to the dashboard where practical.
- Do not expose an unrestricted shell or unauthenticated REA tool endpoint to the public internet.
- Review [docs/SECURITY.md](docs/SECURITY.md) before deployment.
