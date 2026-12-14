#!/usr/bin/env bash
# Bring this deployment up to date: pull, install dependencies, build the reader, restart the service.
#   ./update.sh               # pull + install + build + restart
#   ./update.sh --no-pull     # first install, or after a manual checkout
#   ./update.sh --no-restart
# Environment: PNPM (default "npx --yes pnpm@10"), SERVICE (default apdm-viewer).
set -euo pipefail
cd "$(dirname "$0")"

PNPM="${PNPM:-npx --yes pnpm@10}"
SERVICE="${SERVICE:-apdm-viewer}"
pull=1
restart=1
for arg in "$@"; do
  case "$arg" in
    --no-pull) pull=0 ;;
    --no-restart) restart=0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [ "$pull" = 1 ]; then
  git pull --ff-only
fi
grep '^version=\|^commit=\|^dirty=' DEPLOY_SOURCE | sed 's/^/AP-DM /'

(cd viewer && $PNPM install --frozen-lockfile && $PNPM run build)
uv sync --project scripts --extra kb --frozen

if [ "$restart" = 1 ]; then
  if systemctl cat "$SERVICE" >/dev/null 2>&1; then
    if [ "$(id -u)" = 0 ]; then
      systemctl restart "$SERVICE"
    elif sudo -n true 2>/dev/null; then
      sudo systemctl restart "$SERVICE"
    else
      echo "built; restart with: sudo systemctl restart $SERVICE"
      exit 0
    fi
    systemctl --no-pager --lines=0 status "$SERVICE" || true
  else
    echo "systemd unit $SERVICE not installed; start by hand: cd viewer && VIEWER_HOST=0.0.0.0 node_modules/.bin/vite preview"
  fi
fi
