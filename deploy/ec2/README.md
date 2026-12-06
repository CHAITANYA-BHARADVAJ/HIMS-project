# EC2 Caddy Setup — HIMS Billing & Finance Patient Portal

This folder configures Caddy on the central AWS EC2 server (`3.111.31.60.nip.io`) to serve the Billing & Finance frontend (`dist/`) over HTTPS while keeping all Express backend routes (`/api`, `/api/*`, and `/health`) unchanged.

## Quick Setup (Packaged Bundle — No Node.js or Git Required on EC2)

1. Copy `hims-billing-ec2-setup.tar.gz` onto the EC2 instance (for example via `scp`).
2. Extract and run the auto-detecting setup script:

```bash
tar -xzf hims-billing-ec2-setup.tar.gz
sudo bash hims-billing-ec2-setup/setup-caddy.sh
```

> **Preview first (optional):** Run `bash hims-billing-ec2-setup/setup-caddy.sh --dry-run` to inspect the detected Caddy mode (`native` systemd vs `docker`), preserved Express upstream, and proposed `Caddyfile` before changing anything.

## What `setup-caddy.sh` Does Automatically

- **Auto-detects Caddy runtime:** Supports both host-installed `systemd` Caddy (`/etc/caddy/Caddyfile`) and a running Docker `caddy` container.
- **Preserves your existing backend:** Extracts your existing `reverse_proxy` target (such as `localhost:3000`, `127.0.0.1:3000`, or `backend:3000`) and leaves global options and any other domain blocks untouched.
- **Backs up & validates before reload:** Creates a timestamped `Caddyfile.bak.*` backup, validates syntax with `caddy validate`, automatically rolls back if validation fails, and reloads Caddy cleanly.
- **Verifies live routes:** Checks `https://3.111.31.60.nip.io/health`, `/`, `/pay/...`, `/api`, and `/assets/*.js`.

## Note for Docker Compose Setups

If Caddy runs inside Docker and `/srv/billing-client` is not yet mounted in your `docker-compose.yml`, `setup-caddy.sh` copies `dist/` into the running container so patient links work immediately, then prints the exact `volumes:` line to persist across future container rebuilds:

```yaml
services:
  caddy:
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - /srv/billing-client:/srv/billing-client:ro
```

## Updating Frontend Assets Later

Whenever the Billing UI changes, regenerate the bundle locally (`npm run package:ec2`), copy it to EC2, and re-run `sudo bash hims-billing-ec2-setup/setup-caddy.sh`.
