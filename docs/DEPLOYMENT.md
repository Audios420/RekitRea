# VPS Agent Handoff — Deployment

Target: Hostinger VPS, Ubuntu 24.04.5 LTS. Intended hostname: `rea.rekit.tech`.

## Safety rules

1. Never request or print the user's private SSH key, SSH passphrase, VPS password, or API keys.
2. Do not expose port 3000 publicly. The Node service binds to loopback; Nginx is the public entry point.
3. Keep secrets in `/etc/rekitrea/control-center.env` with mode 600.
4. Do not run `do-release-upgrade` as part of this deployment.
5. Back up the current directory before replacing an existing deployment.
6. The REA adapter is disabled by default. Do not represent jobs as executed until the actual REA runtime and adapter have been integrated and tested.

## Initial deployment

Run as a privileged VPS operator after reviewing this repository:

```bash
apt-get update
apt-get install -y nginx git curl ca-certificates
# Install a supported Node.js 22.19+ or 24 LTS release using the approved
# NodeSource/Ubuntu installation procedure for this VPS.
node --version
npm --version
id rea >/dev/null 2>&1 || useradd --system --home /opt/rekitrea --shell /usr/sbin/nologin rea
install -d -o rea -g rea /opt/rekitrea /etc/rekitrea
```

Clone the repository into a staging directory, validate it, then promote:

```bash
git clone https://github.com/Audios420/RekitRea.git /opt/rekitrea
chown -R rea:rea /opt/rekitrea
```

Create `/etc/rekitrea/control-center.env` with at least:
- `HOST=127.0.0.1`
- `PORT=3000`
- `NODE_ENV=production`
- `DASHBOARD_TOKEN=<long random value>`
- Optional `OPENROUTER_API_KEY=<server-side key>`
- Keep `REA_ADAPTER_ENABLED=false` until adapter implementation is verified.

Then:
```bash
chmod 600 /etc/rekitrea/control-center.env
cp /opt/rekitrea/deployment/rea-control-center.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now rea-control-center
nginx -t
```

Configure DNS A record `rea` to the VPS public IPv4. Enable the Nginx site using `deployment/nginx-rea.conf`, test Nginx, then issue a Let's Encrypt certificate with Certbot. Force HTTPS after certificate issuance.

## Updating from GitHub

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
npm run check
systemctl restart rea-control-center
systemctl --no-pager --full status rea-control-center
```

Do not configure an unattended webhook that executes arbitrary shell commands. If automated deployment is later added, use a narrowly scoped deploy key/token, signed/restricted workflow, immutable commit SHA, and an allowlisted deploy script.
