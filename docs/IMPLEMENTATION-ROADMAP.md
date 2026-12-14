# REA Control Center 2.0 — Implementation Roadmap

This is the target scope. Work is delivered as reviewable feature branches and pull requests; production main and the VPS are not changed without an explicit deployment/merge decision.

## Phase 0 — Secure baseline (in progress)
- [x] Stop passing the entire dashboard environment to the REA child process.
- [ ] Add a narrow explicit allowlist for provider environment variables and document it.
- [ ] Fix static path containment and validate request sizes/content types.
- [x] Replace client-side confirmation booleans with server-issued, one-time approvals bound to exact tool/argument hashes.
- [x] Persist jobs, events, approvals, and audit records in SQLite.
- [x] Validate tool arguments using JSON Schema 2020-12.
- [x] Mark in-progress jobs interrupted after restart; do not automatically replay them.
- [ ] Validate REA tool arguments against advertised schemas.
- [ ] Remove hardcoded health score and illustrative telemetry from production status.
- [ ] Add tests for authentication, authorization, input validation, and process environment isolation.
- [ ] Add deployment readiness and rollback checks.

## Phase 1 — Durable control plane
- PostgreSQL migrations and repository layer.
- Durable projects, investigations, jobs, job attempts, event history, approvals, and audit records.
- Redis/BullMQ queue with bounded concurrency, retry policy, deadlines, and cancellation semantics.
- SSE event streaming with reconnect/replay cursor.
- Session authentication, secure cookies, CSRF protection, rate limiting, and admin roles.
- Real host telemetry (CPU, memory, disk, process, queue depth) with timestamps and explicit unavailable states.

## Phase 2 — AI Investigation Director
- [x] OpenRouter model listing and server-side connectivity check.
- [x] Planner produces a bounded, reviewable plan before execution.
- [x] Validate every proposed tool name against the live REA catalog and arguments against the current JSON Schema.
- [x] Human approval classification is displayed per proposed step; planning never executes tools.
- [ ] Capability-aware model profiles and fallback routing.
- [ ] Tool-calling execution loop with per-action approvals.
- [ ] Multi-step jobs, bounded retries, context compaction, and evidence-aware continuation.
- [ ] Per-investigation token, cost, duration, and tool-call budgets.

## Phase 3 — Evidence Vault and project workspace
- Artifact intake with type/size limits, checksums, and isolated storage.
- Immutable raw evidence, indexed metadata, searchable excerpts, and provenance.
- Evidence graph connecting claims, artifacts, tool calls, jobs, and reports.
- Investigation history and reproducible exports.
- Version/build comparison workspace with structural and behavioral change summaries.
- Evidence-linked reports with supported/contradicted/unresolved claim status.

## Phase 4 — Advanced intelligence
- Specialist coordinator/static/runtime/diff/verification/report roles.
- Persistent project memory derived only from user-approved evidence and decisions.
- Investigation replay with model prompts, tool calls, approvals, evidence, costs, and conclusions.
- Reconstruction workspace for proposed specifications, each statement linked to evidence.
- Scheduled re-analysis when a new authorized artifact/version is added.
- Model evaluation suite and routing policies based on quality, latency, cost, and capability.

## Phase 5 — Operations and release quality
- Backup/restore automation and tested recovery procedures.
- Notifications for job completion, failures, budget thresholds, and security events.
- Deployment by immutable commit SHA with health checks and automatic rollback.
- Dependency and container scanning, SBOM, secret scanning, and release attestations.
- Operator runbooks, alerting, retention policies, and audit export.

## Definition of done
A phase is complete only when migrations, API contracts, UI states, security controls, tests, documentation, and end-to-end verification are present. A mocked graph, hardcoded status, or placeholder response does not count as a working feature.