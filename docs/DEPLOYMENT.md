# VPS Agent Handoff — Deployment

Target: Hostinger VPS, Ubuntu 24.04.5 LTS. Intended hostname: `rea.rekit.tech`.

## Safety rules

1. Never request or print the user's private SSH key, SSH passphrase, VPS password, or API keys.
2. Do not expose port 3000 publicly. The Node service binds to loopback; Nginx is the public entry point.
3. Keep secrets in `/etc/rekitrea/control-center.env` with mode 600.
4. Do not run `do-release-upgrade` as part of this deployment.
5. Back up the current directory before replacing an existing deployment.
6. Run the dashboard under a dedicated unprivileged account (for example `rea`), not root.
7. The REA MCP process inherits that account's permissions. Restrict its workspace and do not give it access to secrets or unrelated user data.
8. REA is an agent-oriented toolkit; this dashboard version is a direct MCP tool runner, not an autonomous natural-language agent.

## 1. Verify the host

Run and record:
```bash
uname -m
cat /etc/os-release
node --version
npm --version
command -v ps
```

Current REA documentation requires Node.js 22.x at least 22.23.4, 24.x at least 24.22.1, or 26.x at least 26.12.1. Do not assume any version in between is supported. Install a supported LTS version and confirm npm is paired with it. Ubuntu requires `procps` so REA can find a procps-compatible `ps`.

## 2. Install and configure

```bash
apt-get update
apt-get install -y nginx git curl ca-certificates procps
id rea >/dev/null 2>&1 || useradd --system --home /opt/rekitrea --shell /usr/sbin/nologin rea
install -d -o rea -g rea /opt/rekitrea /opt/rekitrea/data /etc/rekitrea
git clone https://github.com/Audios420/RekitRea.git /opt/rekitrea
chown -R rea:rea /opt/rekitrea
```

Create `/etc/rekitrea/control-center.env` with:
- `HOST=127.0.0.1`
- `PORT=3000`
- `DATA_DIR=/opt/rekitrea/data`
- `DATA_DIR=/opt/rekitrea/data`
- `NODE_ENV=production`
- `DASHBOARD_TOKEN=<long random value>`
- `REA_MCP_COMMAND=npx`
- `REA_MCP_ARGS=["--yes","rea-agents@7.0.0","mcp"]`
- Optional `OPENROUTER_API_KEY=<server-side key>`

Keep the REA package pinned. Upgrade it deliberately after reviewing upstream release notes and rerunning provider readiness checks.

```bash
chmod 600 /etc/rekitrea/control-center.env
chown -R rea:rea /opt/rekitrea/data
chmod 700 /opt/rekitrea/data
chown -R rea:rea /opt/rekitrea/data
chmod 700 /opt/rekitrea/data
cd /opt/rekitrea
npm install --omit=dev
npm run verify
```

Install the systemd unit from `deployment/rea-control-center.service`, then:
```bash
systemctl daemon-reload
systemctl enable --now rea-control-center
systemctl --no-pager --full status rea-control-center
```

Configure DNS A record `rea` to the VPS public IPv4. Enable the Nginx site using `deployment/nginx-rea.conf`, test Nginx, then issue a Let's Encrypt certificate with Certbot. Force HTTPS after certificate issuance.

## 3. Verify REA itself

The first authenticated dashboard request to `/api/status` starts the stdio MCP server and discovers its tools. Verify:
- Dashboard reports REA connected and a nonzero tool count.
- `GET /api/rea/tools` returns the tool names, descriptions and input schemas.
- Submit a low-risk read-only tool with valid arguments for a file/artifact that is explicitly authorized for analysis.
- Confirm a completed result appears in Analysis Jobs.
- Test any deeper provider separately; availability depends on the selected target, OS, architecture and installed provider.

Use the official REA docs:
- https://github.com/morluto/rea/blob/main/docs/getting-started/installation.md
- https://github.com/morluto/rea/blob/main/docs/reference/mcp-contracts.md

REA's docs describe Linux process-supervisor prerequisites and provider-specific requirements. Do not install commercial tools or download unverified binaries without explicit authorization.

## 4. Updating from GitHub

Preferred deployment policy:
1. Work on a feature branch.
2. Run `npm run check` and review the diff.
3. Open a pull request into `main`.
4. Merge only after review and successful GitHub Actions.
5. On VPS, fetch and deploy the reviewed `main` commit. Record the deployed SHA.
6. Keep the previous release directory or commit available for rollback.
7. Restart the service and verify `https://rea.rekit.tech/api/health`.

Example manual update after initial deployment:
```bash
cd /opt/rekitrea
git fetch origin
git checkout main
git pull --ff-only origin main
npm install --omit=dev
npm run check
systemctl restart rea-control-center
systemctl --no-pager --full status rea-control-center
```

Do not configure an unattended webhook that executes arbitrary shell commands. If automated deployment is later added, use a narrowly scoped deploy credential, immutable commit SHA, and allowlisted deploy script.
