#!/usr/bin/env bash
# Bring this deployment up to date: pull, install dependencies, build the reader, restart the service.
#   ./update.sh                 # pull + install + build + restart
#   ./update.sh --no-pull       # first install, or after a manual checkout
#   ./update.sh --no-restart
# Restart backend (auto by default):
#   ./update.sh                 # systemd unit installed → systemctl; else → ./start.sh restart
#   ./update.sh --script        # force ./start.sh restart (containers / no systemd)
#   ./update.sh --systemd       # force systemctl restart
# Environment: PNPM (default "npx --yes pnpm@10"), SERVICE (default apdm-viewer).
set -euo pipefail
cd "$(dirname "$0")"

PNPM="${PNPM:-npx --yes pnpm@10}"
SERVICE="${SERVICE:-apdm-viewer}"
pull=1
restart=1
# auto | script | systemd
restart_via=auto
for arg in "$@"; do
  case "$arg" in
    --no-pull) pull=0 ;;
    --no-restart) restart=0 ;;
    --script|--start-sh) restart_via=script ;;
    --systemd) restart_via=systemd ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [ "$pull" = 1 ]; then
  git pull --ff-only
fi
grep '^version=\|^commit=\|^dirty=' DEPLOY_SOURCE | sed 's/^/AP-DM /'

(cd viewer && $PNPM install --frozen-lockfile && $PNPM run build)
uv sync --project scripts --extra kb --frozen

systemd_available() {
  command -v systemctl >/dev/null 2>&1 && systemctl cat "$SERVICE" >/dev/null 2>&1
}

restart_systemd() {
  if [ "$(id -u)" = 0 ]; then
    systemctl restart "$SERVICE"
  elif sudo -n true 2>/dev/null; then
    sudo systemctl restart "$SERVICE"
  else
    echo "built; restart with: sudo systemctl restart $SERVICE"
    exit 0
  fi
  systemctl --no-pager --lines=0 status "$SERVICE" || true
}

restart_script() {
  if [ ! -x ./start.sh ]; then
    chmod +x ./start.sh
  fi
  ./start.sh restart
  ./start.sh status || true
}

if [ "$restart" = 1 ]; then
  case "$restart_via" in
    script)
      restart_script
      ;;
    systemd)
      if ! command -v systemctl >/dev/null 2>&1; then
        echo "systemctl not found; use ./update.sh --script" >&2
        exit 1
      fi
      if ! systemctl cat "$SERVICE" >/dev/null 2>&1; then
        echo "systemd unit $SERVICE not installed; use ./update.sh --script or install the unit" >&2
        exit 1
      fi
      restart_systemd
      ;;
    auto)
      if systemd_available; then
        restart_systemd
      else
        restart_script
      fi
      ;;
  esac
fi
