# Deploying to Your Linux VPS (Auto-Deploy on `git push main`)

Because your VPS already runs other services on port `3000` (and `80`/`443`), this setup runs Stardust Poker on an isolated internal port (**`3140`** by default, easily changed via `PORT`) bound to `127.0.0.1`, and routes your subdomain through your existing **Nginx** or **Caddy** reverse proxy.

---

## 1. Pick a Free Internal Port on Your VPS

SSH into your server and confirm port `3140` (or whichever port you want) is free:

```bash
ss -tulpn | grep 3140
```

*(If `3140` is in use, pick any free port like `3210` and update it in `felt-poker.service`, your reverse proxy config, and the `APP_PORT` GitHub secret.)*

Also check your Node path (`which npx` — e.g. `/usr/bin/npx` or `/usr/local/bin/npx`) and Node version (`node -v`, Node 20+ recommended).

---

## 2. Clone Repo & Initial Build on the VPS

```bash
sudo mkdir -p /var/www/felt-poker
sudo chown -R $USER:$USER /var/www/felt-poker
git clone https://github.com/<YOUR_USER>/<YOUR_REPO>.git /var/www/felt-poker
cd /var/www/felt-poker
npm install --include=optional
npm run build
```

---

## 3. Set Up the `systemd` Service

1. Copy `deploy/felt-poker.service`:
   ```bash
   sudo cp /var/www/felt-poker/deploy/felt-poker.service /etc/systemd/system/felt-poker.service
   ```
2. Edit `/etc/systemd/system/felt-poker.service`:
   - Replace `YOUR_VPS_USER` with your SSH username (`$USER`).
   - Adjust `PORT=3140` or `ExecStart=` path (`which npx`) if needed.
3. Enable and start it:
   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable felt-poker
   sudo systemctl start felt-poker
   curl -fsS http://127.0.0.1:3140/healthz
   # Expected: {"ok":true}
   ```
4. Allow GitHub Actions' SSH user to restart the service without a password:
   ```bash
   sudo visudo -f /etc/sudoers.d/felt-poker
   ```
   Add this line (replacing `YOUR_VPS_USER`):
   ```text
   YOUR_VPS_USER ALL=(ALL) NOPASSWD: /bin/systemctl restart felt-poker, /bin/journalctl -u felt-poker *
   ```

---

## 4. Point Your Subdomain (Cloudflare + Existing Proxy)

### A. DNS Record (Cloudflare / External DNS)
Add an **`A`** record:
- **Name:** `poker` (or your subdomain)
- **IPv4:** `<YOUR_VPS_IP>`
- **Cloudflare Proxy:** If orange cloud is ON, set **SSL/TLS → Overview** to **Full (strict)**.

### B. Reverse Proxy (Use Whichever Proxy Already Owns Ports 80/443)

- **If your VPS already runs Nginx:**
  ```bash
  sudo cp /var/www/felt-poker/deploy/nginx-felt-poker.conf /etc/nginx/sites-available/felt-poker
  # Edit server_name poker.yourdomain.com (and port if changed)
  sudo ln -s /etc/nginx/sites-available/felt-poker /etc/nginx/sites-enabled/felt-poker
  sudo nginx -t && sudo systemctl reload nginx
  sudo certbot --nginx -d poker.yourdomain.com
  ```

- **If your VPS already runs Caddy:**
  Append the block from `deploy/Caddyfile` to `/etc/caddy/Caddyfile`, replace `poker.yourdomain.com`, and run:
  ```bash
  sudo systemctl reload caddy
  ```

> **Important:** HTTPS (`https://` / `wss://`) is required by iOS Safari & Android Chrome for **Keep Screen Awake** (`WakeLock`), **Copy Link**, and **Native Share**.

---

## 5. Enable Auto-Deploy from Your Laptop (GitHub Actions)

1. Generate a dedicated SSH deploy key on the VPS (or your laptop):
   ```bash
   ssh-keygen -t ed25519 -C "github-deploy-felt-poker" -f ~/.ssh/felt_deploy -N ""
   cat ~/.ssh/felt_deploy.pub >> ~/.ssh/authorized_keys
   cat ~/.ssh/felt_deploy   # Copy this private key
   ```
2. In your GitHub repository go to **Settings → Secrets and variables → Actions** and add:
   - `VPS_HOST` — your server IP or hostname
   - `VPS_USER` — your SSH user
   - `VPS_SSH_KEY` — the private key (`felt_deploy`)
   - *(Optional)* `VPS_PORT` — SSH port if not `22`
   - *(Optional)* `VPS_APP_DIR` — if not `/var/www/felt-poker`
   - *(Optional)* `APP_PORT` — if not `3140`

---

## 6. Daily Workflow

```bash
# Push code from your laptop:
git add .
git commit -m "Update table UI"
git push origin main
```

GitHub Actions automatically runs `npm test`, `npm run typecheck`, and `npm run build`, then SSHes into your VPS to pull, rebuild, restart `felt-poker`, and verify `/healthz`.

> **Tip:** Active tables live in server memory, so push to `main` between game nights rather than while friends are mid-hand.
