# Security and Operational Boundaries

- The dashboard is a control-plane UI, not a general-purpose terminal.
- All API routes except the basic health probe require a bearer token in production.
- Keep the dashboard behind HTTPS. Consider VPN or IP allowlisting for administrative access.
- The REA MCP child process receives only a small baseline environment (PATH, HOME, temp and locale variables). Additional provider credentials must be explicitly named in REA_CHILD_ENV_ALLOWLIST as a comma-separated list. Never add DASHBOARD_TOKEN or OPENROUTER_API_KEY.
- The REA MCP child process inherits the operating-system permissions of the dashboard service account. Use a dedicated unprivileged account and a restricted analysis workspace.
- Do not expose arbitrary shell execution endpoints.
- The API accepts only tool names advertised by the live REA MCP server and validates arguments against the advertised JSON schema. Non-read-only or destructive calls require a server-issued, expiring, one-time approval bound to the exact tool and argument hash.
- A confirmation checkbox is not a substitute for reviewing tool arguments. Review the operation description, target paths and side effects before running it.
- Do not put OpenRouter or provider credentials in browser JavaScript, HTML, GitHub commits, screenshots, or issue reports.
- Rotate credentials immediately if exposed.
- Restrict REA's file access to an explicit workspace. Do not mount SSH keys, application secrets, or unrelated user directories into its workspace.
- Jobs, events, approvals, and audit events are persisted in SQLite. A running job is marked interrupted on process restart and is not automatically replayed. Back up the SQLite database and its WAL files consistently.
- The direct tool runner does not yet provide multi-user identity, persistent audit storage, streamed logs, cancellation, or conversational agent planning. Add these before broad or shared production use.
- The UI health indicator reports API/MCP connectivity; it is not a measured CPU, memory, disk or provider-health score.
