# REA Control Center

A mobile-friendly control dashboard and API starter for operating REA on a VPS.

## Current implementation

- Dark engineering overview inspired by the supplied SentinelOps layout.
- Live health pulse, KPI cards, CI/pipeline-style activity chart, and live activity feed.
- Node.js API with health, status, jobs, events, and model endpoints.
- Optional OpenRouter model listing and chat connectivity test.
- Bearer-token protection for API operations.
- Deployment examples for Ubuntu 24.04, systemd, and Nginx.
- GitHub Actions validation workflow.

> **Important:** The dashboard/API is a control-plane starter. It does not claim that REA analysis is running until the REA adapter is connected and configured. Job submission currently records jobs in the local queue and reports adapter status clearly.

## Requirements

- Node.js 22.19+ (Node.js 24 LTS recommended)
- npm
- Ubuntu 24.04+ for the supplied VPS deployment examples

## Local development

```bash
cp .env.example .env
npm start
```

Open http://localhost:3000. Set a strong `DASHBOARD_TOKEN` before exposing the service.

## Configuration

See [.env.example](.env.example) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## GitHub deployment flow

Push dashboard/backend changes to a feature branch, open a pull request, let Actions validate it, then merge to `main`. The VPS agent should deploy only reviewed commits from `main`, retain the previous release for rollback, and never copy secrets into Git.

## Security

- Keep `DASHBOARD_TOKEN`, `OPENROUTER_API_KEY`, and other secrets in the VPS environment, not Git.
- Put the service behind HTTPS (Nginx + Let's Encrypt).
- Restrict inbound access to the dashboard where practical.
- Do not expose an unrestricted shell or REA execution endpoint to the public internet.
- Review [docs/SECURITY.md](docs/SECURITY.md) before deployment.
