# Sourced by start.sh and update.sh (ROOT must be set): per-server settings and the PATH a login shell would have.
# kubectl exec and postStart hooks do not read ~/.bashrc, so uv (~/.local/bin) and nvm's node are otherwise missing.

if [ -f "$ROOT/deploy.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT/deploy.env"
  set +a
fi

if [ -n "${HOME:-}" ]; then
  for d in "$HOME/.local/bin" "$HOME/.cargo/bin"; do
    if [ -d "$d" ] && [[ ":$PATH:" != *":$d:"* ]]; then PATH="$d:$PATH"; fi
  done
fi
export PATH

# nvm is not written for `set -eu`; callers run with both on.
load_nvm() {
  local dir="${NVM_DIR:-${HOME:-/nonexistent}/.nvm}"
  [ -s "$dir/nvm.sh" ] || return 1
  export NVM_DIR="$dir"
  set +eu
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh"
  set -eu
}

# node:sqlite needs Node.js >= 22.13
node_ok() {
  command -v node >/dev/null 2>&1 &&
    node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)'
}

node_ok || load_nvm || true
