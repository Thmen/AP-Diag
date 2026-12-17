#!/usr/bin/env bash
# Bring this deployment up to date: pull, install dependencies, build the reader, restart the service.
#   ./update.sh                 # pull + install + build + restart
#   ./update.sh --no-pull       # first install, or after a manual checkout
#   ./update.sh --no-restart
# Restart backend (auto by default):
#   ./update.sh                 # systemd unit installed → systemctl; else → ./start.sh restart
#   ./update.sh --script        # force ./start.sh restart (containers / no systemd)
#   ./update.sh --systemd       # force systemctl restart
# Environment (or deploy.env): PNPM (default "npx --yes pnpm@10"), SERVICE (default apdm-viewer),
# VIEWER_NODE_VERSION, and VIEWER_USE_MIRRORS / VIEWER_MIRROR_* for package sources (see deploy.env.example).
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(pwd -P)"
# deploy.env, plus uv and nvm's node on PATH
. "$ROOT/env.sh"

# Package sources. VIEWER_USE_MIRRORS=1 (default): the VIEWER_MIRROR_* URLs (Huawei mirrors unless set; an
# empty one skips that tool). 0: no mirror is set, so each tool uses its own default (the official registries,
# or whatever ~/.npmrc, uv.toml and the like on this host say).
for var in npm_config_registry NVM_NODEJS_ORG_MIRROR NVM_IOJS_ORG_MIRROR UV_DEFAULT_INDEX UV_PYTHON_INSTALL_MIRROR; do
  [ -n "${!var:-}" ] || unset "$var" # an empty value would break npm
done
case "${VIEWER_USE_MIRRORS:-1}" in
  1|on|true|yes)
    echo "package sources: mirrors (VIEWER_USE_MIRRORS=${VIEWER_USE_MIRRORS:-1})"
    for pair in \
      "npm_config_registry=${VIEWER_MIRROR_NPM-https://mirrors.tools.huawei.com/npm}" \
      "NVM_NODEJS_ORG_MIRROR=${VIEWER_MIRROR_NODEJS-https://mirrors.tools.huawei.com/nodejs}" \
      "NVM_IOJS_ORG_MIRROR=${VIEWER_MIRROR_IOJS-https://mirrors.tools.huawei.com/iojs}" \
      "UV_DEFAULT_INDEX=${VIEWER_MIRROR_PYPI-https://mirrors.tools.huawei.com/pypi/simple}" \
      "UV_PYTHON_INSTALL_MIRROR=${VIEWER_MIRROR_PYTHON-https://uv.tool.huawei.com}"; do
      if [ -n "${pair#*=}" ]; then
        export "${pair?}"
        echo "  ${pair}"
      fi
    done
    ;;
  0|off|false|no)
    echo "package sources: tool defaults (VIEWER_USE_MIRRORS=$VIEWER_USE_MIRRORS)"
    ;;
  *)
    echo "VIEWER_USE_MIRRORS must be 1 or 0, got: $VIEWER_USE_MIRRORS" >&2
    exit 2
    ;;
esac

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

if ! node_ok; then
  if ! type nvm >/dev/null 2>&1 && ! load_nvm; then
    echo "Node.js >= 22.13 not found and nvm is not installed; install one of them first" >&2
    exit 1
  fi
  node_version="${VIEWER_NODE_VERSION:-24}"
  echo "installing Node.js $node_version through nvm"
  set +eu
  nvm install "$node_version" && nvm alias default "$node_version" >/dev/null
  rc=$?
  set -eu
  [ "$rc" = 0 ] && node_ok || { echo "nvm could not provide Node.js >= 22.13" >&2; exit 1; }
fi
echo "node $(node --version)"

if ! command -v uv >/dev/null 2>&1; then
  echo "uv not found on PATH (expected in ~/.local/bin); install it first" >&2
  exit 1
fi

(cd viewer && $PNPM install --frozen-lockfile ${npm_config_registry:+--registry="$npm_config_registry"} && $PNPM run build)

# uv sync --frozen downloads from the URLs recorded in uv.lock (files.pythonhosted.org) whatever the index, and
# --locked rejects a different index, so install the exact locked pins (with hashes) through `uv pip` instead.
reqs="$(mktemp)"
trap 'rm -f "$reqs"' EXIT
uv export --project scripts --extra kb --no-dev --frozen --no-emit-project --no-header --format requirements-txt -o "$reqs" >/dev/null
[ -x scripts/.venv/bin/python ] || (cd scripts && uv venv .venv)
uv pip sync --python scripts/.venv/bin/python --require-hashes "$reqs"

systemd_available() {
  command -v systemctl >/dev/null 2>&1 && systemctl cat "$SERVICE" >/dev/null 2>&1
}

restart_systemd() {
  echo "restarting via systemd unit $SERVICE"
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
  echo "restarting via start.sh"
  bash ./start.sh restart
  bash ./start.sh status || true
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
