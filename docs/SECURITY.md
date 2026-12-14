# Security and Operational Boundaries

- The dashboard is a control-plane UI, not a general-purpose terminal.
- Mutating API routes require a bearer token when one is configured. In production, configure a long random token; the server refuses unauthenticated mutation requests.
- Keep the dashboard behind HTTPS. Consider VPN or IP allowlisting for administrative access.
- Do not add arbitrary shell execution endpoints.
- Do not put OpenRouter or adapter credentials in browser JavaScript, HTML, GitHub commits, screenshots, or issue reports.
- Rotate credentials immediately if exposed.
- Restrict REA's file access to an explicit workspace. Add human approval for destructive or external actions.
- Add persistent storage, user/session management, rate limits, CSRF protections where cookie auth is used, audit retention, and adapter-specific authorization before production use.
- The health score and decorative trend chart are UI indicators, not measured infrastructure metrics. Replace them with real telemetry before relying on them operationally.
