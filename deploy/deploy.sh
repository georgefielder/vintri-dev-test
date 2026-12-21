#!/usr/bin/env bash
# Build locally and ship to the dvs-sites droplet.
# One-time host setup (systemd unit, Caddy block, DNS) is in deploy/README.md.
set -euo pipefail

HOST="${DEPLOY_HOST:-dvs-sites}"
REMOTE_DIR="${REMOTE_DIR:-/opt/vintri-dev-test}"
SERVICE="vintri-dev-test"
DATA_DIR="/var/lib/vintri-dev-test"

cd "$(dirname "$0")/.."

echo "== build backend =="
npm ci --no-audit --no-fund
npm run build

echo "== build front end =="
npm --prefix web ci --no-audit --no-fund
npm --prefix web run build

echo "== ship =="
ssh "$HOST" "mkdir -p '$REMOTE_DIR' '$DATA_DIR'"
rsync -a --delete dist/ "$HOST:$REMOTE_DIR/dist/"
rsync -a --delete web/dist/ "$HOST:$REMOTE_DIR/web/dist/"
rsync -a package.json package-lock.json README.md AI-USAGE.md LICENSE "$HOST:$REMOTE_DIR/"

echo "== production dependencies =="
ssh "$HOST" "cd '$REMOTE_DIR' && npm ci --omit=dev --no-audit --no-fund"

echo "== service unit =="
scp deploy/vintri-dev-test.service "$HOST:/etc/systemd/system/$SERVICE.service"
ssh "$HOST" "systemctl daemon-reload && systemctl enable '$SERVICE' && systemctl restart '$SERVICE'"

echo "== health =="
sleep 2
ssh "$HOST" "curl -fsS http://127.0.0.1:4185/healthz && echo"
echo "deployed"
