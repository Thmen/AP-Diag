#!/usr/bin/env bash
# Upgrade or roll back this deployment to a release (the admin panel's 版本 page runs it; fine by hand too).
#   ./upgrade.sh latest              # main at the newest release
#   ./upgrade.sh v2026.12.16         # a release tag (rollback = an older tag); leaves HEAD detached at it
#
# Steps: git fetch → checkout → `update.sh --no-pull --no-restart` (dependencies, build) → restart.
# UPGRADE_STATE=<file> makes it write key=value progress there (status, step, exit, at) for the admin panel.
# The panel runs a copy of this script from viewer/data/, because checking out another release can replace this file
# while bash is still reading it. The restart is done here rather than by update.sh so that rolling back to a release
# whose update.sh lacks newer options still works.
set -Eeuo pipefail

ROOT="${UPGRADE_ROOT:-$(cd "$(dirname "$0")" && pwd -P)}"
cd "$ROOT"
. "$ROOT/env.sh"
SERVICE="${SERVICE:-apdm-viewer}"
STATE="${UPGRADE_STATE:-}"
target="${1:-}"

state() {
  [ -n "$STATE" ] || return 0
  printf 'status=%s\nstep=%s\nexit=%s\nat=%s\n' "$1" "$2" "${3:-}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$STATE.tmp"
  mv -f "$STATE.tmp" "$STATE"
}
step=start
fail() {
  local rc=$?
  echo "[upgrade] failed at step '$step' (exit $rc)" >&2
  state failed "$step" "$rc"
  exit "$rc"
}
trap fail ERR

if ! [[ "$target" == latest || "$target" =~ ^v[0-9]{4}\.[0-9]{2}\.[0-9]{2}(\.[0-9]+)?$ ]]; then
  echo "usage: $0 latest | vYYYY.MM.DD[.N]" >&2
  state failed usage 2
  exit 2
fi

echo "[upgrade] $(date '+%F %T') target $target, current $(grep '^version=' DEPLOY_SOURCE 2>/dev/null | cut -d= -f2)"
step=fetch
state running "$step"
git fetch --tags --prune --force origin

step=checkout
state running "$step"
if [ "$target" = latest ]; then
  git checkout -q main
  git pull --ff-only
else
  git rev-parse -q --verify "refs/tags/$target" >/dev/null || { echo "[upgrade] no such release: $target" >&2; false; }
  git checkout -q --detach "$target"
fi
echo "[upgrade] now at $(git describe --tags --always) ($(grep '^version=' DEPLOY_SOURCE | cut -d= -f2))"

step=build
state running "$step"
bash ./update.sh --no-pull --no-restart

step=restart
state restarting "$step"
if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet "$SERVICE" 2>/dev/null; then
  # systemd stops this script together with the old service (same cgroup); the new viewer reports the outcome.
  if [ "$(id -u)" = 0 ]; then systemctl restart "$SERVICE"; else sudo -n systemctl restart "$SERVICE"; fi
else
  bash ./start.sh restart
fi
state done "$step" 0
echo "[upgrade] $(date '+%F %T') done"
