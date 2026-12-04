#!/bin/bash
# Takes a fresh Raspberry Pi OS (bookworm, 64-bit) install to the running site stack: phase 2 (hardening)
# and phase 3 (the Docker stack) of PLAN.md. Idempotent: safe to run again; it only changes what differs.
# This is the main disaster-recovery path (tested in phase 9).
#
#   git clone <repo> && cd <repo>/infra/pi && ./setup.sh [--no-upgrade]
#
# Run it as the admin user (with sudo), from a LAN or tailnet SSH session. It never prints secrets.
# After it: copy /opt/site/.env into Bitwarden if it was just created, join Tailscale if asked, then
# (phase 9) restore the Umami database with restic.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
PI_USER=${SUDO_USER:-$(id -un)}
SITE=/opt/site
UPGRADE=1
[ "${1:-}" = "--no-upgrade" ] && UPGRADE=0

DOCKER_FPR=9DC858229FC7DD38854AE2D88D81803C0EBFCD88      # Docker's release key (docs.docker.com)
TAILSCALE_FPR=2596A99EAAB33821893C0A79458CA832957F5868   # Tailscale's package key (pkgs.tailscale.com)

say() { printf '\n== %s\n' "$*"; }
[ "$PI_USER" != root ] || { echo "Run as the admin user, not root (sshd allows only that user)."; exit 1; }
[ "$(dpkg --print-architecture)" = arm64 ] || { echo "Expected a 64-bit (arm64) OS."; exit 1; }
. /etc/os-release
[ "$VERSION_CODENAME" = bookworm ] || echo "Warning: written for bookworm, this is $VERSION_CODENAME."

# install SRC DEST MODE: copy only if different; returns 0 when the file changed
install_file() {
  if sudo cmp -s "$1" "$2"; then return 1; fi
  sudo install -D -m "$3" "$1" "$2"; echo "  updated $2"; return 0
}

# key URL FILE FINGERPRINT: download a repository key and refuse it unless the fingerprint matches
fetch_key() {
  local tmp; tmp=$(mktemp)
  curl -fsSL "$1" -o "$tmp"
  if ! gpg --show-keys --with-colons "$tmp" 2>/dev/null | grep -q "^fpr:::::::::$3:"; then
    echo "Key from $1 does not have fingerprint $3. Stopping."; rm -f "$tmp"; exit 1
  fi
  sudo install -D -m 644 "$tmp" "$2"; rm -f "$tmp"
}

# ---------------------------------------------------------------------------------------------- phase 2
say "Packages"
sudo apt-get update -qq
[ $UPGRADE = 1 ] && sudo DEBIAN_FRONTEND=noninteractive apt-get -y -q full-upgrade
sudo DEBIAN_FRONTEND=noninteractive apt-get -y -q install ufw unattended-upgrades ca-certificates curl gnupg openssl rsync jq

say "SSH: keys only, no root, LAN and tailnet only"
tmp=$(mktemp); sed "s/@PI_USER@/$PI_USER/g" "$HERE/files/sshd-10-hardening.conf" > "$tmp"
if install_file "$tmp" /etc/ssh/sshd_config.d/10-hardening.conf 644; then
  sudo sshd -t && sudo systemctl reload ssh
fi
rm -f "$tmp"

say "Firewall"
install_file "$HERE/files/ufw-rules.sh" /usr/local/sbin/site-ufw-rules 755 || true
sudo /usr/local/sbin/site-ufw-rules >/dev/null

say "Security updates (Debian security only, reboot at 04:30 if needed)"
install_file "$HERE/files/apt-20auto-upgrades" /etc/apt/apt.conf.d/20auto-upgrades 644 || true
install_file "$HERE/files/apt-52unattended-upgrades-site" /etc/apt/apt.conf.d/52unattended-upgrades-site 644 || true

say "Hardware watchdog"
if install_file "$HERE/files/systemd-watchdog.conf" /etc/systemd/system.conf.d/watchdog.conf 644; then
  sudo systemctl daemon-reexec
fi

say "Kernel: memory cgroup (Raspberry Pi kernels boot with cgroup_disable=memory; Docker limits need it)"
CMDLINE=/boot/firmware/cmdline.txt
if ! grep -q 'cgroup_enable=memory' "$CMDLINE"; then
  sudo cp -p "$CMDLINE" "$CMDLINE.bak-$(date +%Y%m%d)"
  sudo sed -i '1 s/$/ cgroup_enable=memory/' "$CMDLINE"   # the file is a single line
  echo "  updated $CMDLINE"
  REBOOT=1
fi

say "Docker Engine + Compose (download.docker.com)"
if [ ! -f /etc/apt/keyrings/docker.asc ]; then
  fetch_key https://download.docker.com/linux/debian/gpg /etc/apt/keyrings/docker.asc $DOCKER_FPR
fi
tmp=$(mktemp); printf 'Types: deb\nURIs: https://download.docker.com/linux/debian\nSuites: %s\nComponents: stable\nArchitectures: arm64\nSigned-By: /etc/apt/keyrings/docker.asc\n' "$VERSION_CODENAME" > "$tmp"
install_file "$tmp" /etc/apt/sources.list.d/docker.sources 644 || true; rm -f "$tmp"

say "Tailscale (pkgs.tailscale.com)"
if [ ! -f /usr/share/keyrings/tailscale-archive-keyring.gpg ]; then
  fetch_key "https://pkgs.tailscale.com/stable/debian/$VERSION_CODENAME.noarmor.gpg" /usr/share/keyrings/tailscale-archive-keyring.gpg $TAILSCALE_FPR
fi
tmp=$(mktemp); printf '# Tailscale packages for debian %s\ndeb [signed-by=/usr/share/keyrings/tailscale-archive-keyring.gpg] https://pkgs.tailscale.com/stable/debian %s main\n' "$VERSION_CODENAME" "$VERSION_CODENAME" > "$tmp"
install_file "$tmp" /etc/apt/sources.list.d/tailscale.list 644 || true; rm -f "$tmp"

sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get -y -q install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin tailscale
if install_file "$HERE/files/docker-daemon.json" /etc/docker/daemon.json 644; then
  sudo systemctl restart docker
fi
sudo systemctl enable --now docker tailscaled >/dev/null

# ---------------------------------------------------------------------------------------------- phase 3
say "Site stack in $SITE"
sudo install -d -m 755 "$SITE"
# deploys run as their own unprivileged user, which owns the releases and nothing else
id site-deploy >/dev/null 2>&1 || sudo useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin site-deploy
sudo install -d -m 755 -o site-deploy -g site-deploy "$SITE/releases"
sudo chown -R site-deploy:site-deploy "$SITE/releases"
install_file "$HERE/compose.yaml" "$SITE/compose.yaml" 644 || true
install_file "$HERE/Caddyfile" "$SITE/Caddyfile" 644 || true

if ! sudo test -f "$SITE/.env"; then
  # New secrets, generated here and never printed. Copy them into Bitwarden (USER ACTION).
  # When restoring a dead Pi, put the old .env back from Bitwarden instead: the database needs the old
  # Postgres password, and the old APP_SECRET keeps Umami logins valid.
  tmp=$(mktemp)
  {
    echo "# Secrets for the site stack. Mode 600, root only. Kept in Bitwarden too."
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"
    echo "UMAMI_APP_SECRET=$(openssl rand -hex 32)"
    echo "# phase 6: the Cloudflare tunnel token, and COMPOSE_PROFILES=tunnel to start cloudflared"
    echo "TUNNEL_TOKEN="
    echo "COMPOSE_PROFILES="
  } > "$tmp"
  sudo install -m 600 -o root -g root "$tmp" "$SITE/.env"; rm -f "$tmp"
  NEW_ENV=1
fi
sudo chmod 600 "$SITE/.env"

compose() { sudo docker compose --project-directory "$SITE" -f "$SITE/compose.yaml" "$@"; }
compose config --quiet
compose pull --quiet
compose up -d --remove-orphans

say "Deploys: pull the latest GitHub Release every 5 minutes (phase 4)"
sudo install -d -m 755 "$SITE/bin"
install_file "$HERE/deploy-pull.sh" "$SITE/bin/deploy-pull.sh" 755 || true
install_file "$HERE/rollback.sh" "$SITE/bin/rollback.sh" 755 || true
if ! sudo test -f "$SITE/deploy.env"; then
  # the repository to pull from: SITE_REPO=owner/name in the environment, or this checkout's origin
  repo=${SITE_REPO:-$(git -C "$HERE" remote get-url origin 2>/dev/null | sed -E 's#^(https://github.com/|git@github.com:)##; s#\.git$##' || true)}
  [ -n "$repo" ] || { echo "Set SITE_REPO=owner/name (the GitHub repository) and run again."; exit 1; }
  tmp=$(mktemp)
  printf '# Read by deploy-pull.sh. HC_DEPLOY_URL: the healthchecks ping URL for deploys (optional).\nSITE_REPO=%s\nHC_DEPLOY_URL=\n' "$repo" > "$tmp"
  sudo install -m 640 -o root -g site-deploy "$tmp" "$SITE/deploy.env"; rm -f "$tmp"
fi
units=0
install_file "$HERE/files/site-deploy.service" /etc/systemd/system/site-deploy.service 644 && units=1
install_file "$HERE/files/site-deploy.timer" /etc/systemd/system/site-deploy.timer 644 && units=1
[ $units = 1 ] && sudo systemctl daemon-reload
sudo systemctl enable --now site-deploy.timer >/dev/null

say "Done"
[ -L "$SITE/releases/current" ] || echo "No release yet: the deploy timer installs the latest within 5 minutes (sudo systemctl start site-deploy to do it now)."
[ "${NEW_ENV:-0}" = 1 ] && echo "USER ACTION: new secrets in $SITE/.env. Copy them into Bitwarden (sudo cat $SITE/.env, in your own terminal)."
tailscale status >/dev/null 2>&1 || echo "USER ACTION: join the tailnet: sudo tailscale up --ssh=false (then disable key expiry in the admin console)."
[ "${REBOOT:-0}" = 1 ] && echo "Reboot needed (sudo reboot) for the memory limits, then: cd $SITE && sudo docker compose up -d --force-recreate"
compose ps --format 'table {{.Name}}\t{{.Status}}'
