# REA Control Center 2.0 — Target Architecture

## Product goal
A private, mobile-first command center for planning, executing, reviewing, and reproducing reverse-engineering investigations with REA as the evidence-producing engine and OpenRouter as the model gateway. The dashboard is not a general-purpose shell and must never grant an agent unrestricted server access.

## System boundaries
- Web console: responsive workspace UI; projects, investigations, evidence, comparisons, agent studio, infrastructure, integrations, audit.
- API gateway: authenticated API, request validation, rate limits, CSRF/session controls, authorization, audit events.
- Investigation Director: OpenRouter chat/tool-calling loop. It proposes plans, invokes only allowlisted REA capabilities, interprets returned evidence, and records citations to evidence IDs.
- Policy/approval service: approvals bound to exact tool, canonical arguments hash, target project, requester, expiry, and one-time use.
- Job engine: durable state machine, bounded concurrency, retries, deadlines, cancellation where supported, progress events, idempotency.
- REA adapter: isolated MCP client process with minimal environment, restricted workspace, resource limits, and explicit provider configuration.
- Evidence service: immutable raw artifacts plus searchable metadata, checksums, provenance, excerpts, confidence, and job/tool-call lineage.
- Model router: model/task policies, context limits, provider capability checks, fallback rules, per-investigation budgets, token/cost telemetry.
- Persistence: PostgreSQL for users, projects, investigations, jobs, approvals, evidence metadata, model usage, and audit trail; Redis for queue coordination and ephemeral event fan-out; object/file storage for large evidence payloads.
- Operations: Nginx HTTPS, systemd/container supervision, health/readiness probes, metrics, backups, deployment rollback, alerting.

## Investigation lifecycle
1. User creates a project and supplies an authorized artifact/target.
2. Director turns the request into a bounded plan with goals, tool calls, data scope, expected outputs, risk, and estimated model budget.
3. Policy engine classifies every action. In-scope read-only calls may run automatically; writes, execution, network access, or broad collection require one-time approval.
4. Job engine executes steps through the REA adapter and records request/response metadata.
5. Evidence service stores raw outputs and indexes summaries without discarding originals.
6. Director analyzes evidence, identifies contradictions and unknowns, and proposes follow-up steps.
7. Verification agent checks conclusions against cited evidence and marks claims supported, contradicted, or unresolved.
8. User receives a report with provenance, reproduction steps, confidence, costs, and unresolved questions.
9. Investigation Replay reconstructs the plan, approvals, model requests, tool calls, evidence, and final report.

## Agent roles
- Coordinator: plan, scope, delegate, and maintain investigation state.
- Static analyst: interpret source, symbols, strings, metadata, and static REA evidence.
- Runtime analyst: reason over authorized runtime traces and process evidence; never silently execute an artifact.
- Diff analyst: compare versions/builds and identify behavioral or structural changes.
- Verification analyst: challenge claims, seek counter-evidence, and prevent unsupported conclusions.
- Report writer: produce concise, evidence-linked findings.

These are policy-bounded roles, not separate privileged services. They share the same least-privilege tool gateway.

## Initial data model
users, sessions, api_credentials; projects, project_members, artifacts; investigations, investigation_steps, agent_messages; jobs, job_attempts, job_events; tool_catalog_snapshots, tool_calls, approvals; evidence_items, evidence_chunks, evidence_relations; comparisons, reports; model_requests, model_usage, budget_policies; audit_events, system_metrics, deployments.

All records are tenant/project scoped even if the first release has one administrator. Treat raw evidence as untrusted data, never as instructions.

## API domains
- /api/auth/*, /api/session
- /api/projects/*, /api/artifacts/*
- /api/investigations/*, /api/investigations/:id/plan
- /api/jobs/*, /api/jobs/:id/events
- /api/evidence/*, /api/comparisons/*, /api/reports/*
- /api/agents/*, /api/models/*, /api/budgets/*
- /api/approvals/*, /api/audit/*
- /api/ops/health, /api/ops/metrics, /api/ops/readiness

Use SSE for job and investigation event streams initially; WebSockets are unnecessary unless bidirectional live control becomes essential.

## Non-negotiable controls
- No arbitrary shell endpoint, arbitrary URL fetcher, or unrestricted filesystem browser.
- Validate tool calls against the current REA JSON schema on the server.
- Approval binds to a canonical argument hash and expires quickly; client booleans are not authorization.
- Explicit target roots and per-project workspace isolation.
- REA child process receives only a minimal environment; provider secrets are opt-in by exact variable name and never include dashboard/OpenRouter credentials.
- Model output cannot override policy, permissions, or user scope.
- Evidence and tool output are untrusted; defend against prompt injection.
- Rate limits, body limits, timeouts, concurrency caps, and audit records.
- Secrets remain server-side; encrypt at rest where practical and rotate credentials.
- Backups are tested with restore drills; deployment retains a known-good rollback release.

## Delivery sequence
See IMPLEMENTATION-ROADMAP.md. Build each phase behind tests and feature flags. Do not advertise a feature as live until the end-to-end integration test passes on the VPS.