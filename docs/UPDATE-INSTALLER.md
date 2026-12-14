# Secure update installer

Production layout: service rea-control-center, account rekitrea, checkout /opt/rekitrea/app, database /opt/rekitrea/data/control-center.sqlite. Keep NoNewPrivileges enabled.

The dashboard must not execute sudo or arbitrary shell commands. A separately installed root-owned coordinator must accept only a single approved 40-character commit SHA, serialize requests, and run all Git, npm and project code as an unprivileged account. Never execute repository scripts as root. The coordinator must independently verify the SHA against a fresh fetch from the fixed public HTTPS repository and a trusted operator-controlled release allowlist. Main branch membership alone is not proof of review.

Before stopping production, stage the exact release in an isolated directory, preserve the existing lockfile, require a matching lockfile for dependency changes, and run npm run verify without production credentials. Reject dirty tracked files and unexpected untracked files. Do not overwrite the existing checkout or lockfile.

Stop the service before taking a consistent SQLite backup; ensure no other writers remain. Preserve database and WAL state together or use SQLite backup API and integrity verification. Keep the old application release intact. Switch releases only after backup succeeds. Restart and verify local and public health and deployed SHA. On failure stop the new service, restore the prior release and consistent database snapshot, restart and verify again. Keep backups private and report rollback failures explicitly. Record durable progress outside the application process. Never expose secrets in logs.

Installation remains disabled until coordinator implementation, approval binding, crash recovery, isolated integration tests, and operator installation have been verified. This document is a design contract, not an executable installer.
