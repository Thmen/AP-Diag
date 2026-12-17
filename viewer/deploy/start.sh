#!/usr/bin/env bash
# Run the viewer without systemd (Kubernetes containers, or any host with no unit installed).
#   ./start.sh start|stop|restart|status
#   ./start.sh admin-token        # issue a new admin token into viewer/data/admin-token.txt (lost all admin tokens)
#
# start detaches via setsid with stdin/stdout/stderr redirected, so SSH / kubectl exec can exit
# without killing the process. PID and log live under viewer/data/ next to the sqlite databases
# and tokens. That directory is usually a persistent volume, so after a pod restart the PID file
# can name an unrelated process: a recorded PID is trusted only while /proc shows it is this
# deployment's supervisor (which also rules out zombies left behind by a non-reaping PID 1).
#
# The daemon is a small supervise loop around `vite preview`; the query service on 127.0.0.1:KB_PORT
# (default VIEWER_PORT + 1) is still spawned by the Vite plugin. stop signals the whole process group, which includes that uv child.
# Settings (port, hosts, tokens) come from the environment or deploy.env; see deploy.env.example.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd -P)"
cd "$ROOT"
SELF="$ROOT/start.sh"
# deploy.env, plus uv and nvm's node on PATH
. "$ROOT/env.sh"

DATA_DIR="${VIEWER_DATA_DIR:-$ROOT/viewer/data}"
PID_FILE="${VIEWER_PID_FILE:-$DATA_DIR/viewer.pid}"
LOG_FILE="${VIEWER_LOG_FILE:-$DATA_DIR/viewer.log}"
LOG_MAX_BYTES="${VIEWER_LOG_MAX_BYTES:-10485760}" # 10 MiB; one rotated copy (.1)
LOG_CHECK_SECS="${VIEWER_LOG_CHECK_SECS:-60}"
RESTART_DELAY="${VIEWER_RESTART_DELAY:-3}"        # doubles while vite keeps crashing quickly
RESTART_MAX_DELAY="${VIEWER_RESTART_MAX_DELAY:-60}"
STOP_TIMEOUT="${VIEWER_STOP_TIMEOUT:-15}"
VITE_BIN="${VITE_BIN:-$ROOT/viewer/node_modules/.bin/vite}"

# Same defaults as the systemd unit: LAN bind, port 28888 (read by vite.config.ts), and a query service
# that runs on the environment update.sh prepared instead of re-syncing it from the lockfile.
export VIEWER_HOST="${VIEWER_HOST:-0.0.0.0}"
export VIEWER_PORT="${VIEWER_PORT:-28888}"
export UV_NO_SYNC=1 UV_FROZEN=1
PORT=$VIEWER_PORT
valid_port() { [[ "$1" =~ ^[0-9]+$ ]] && (($1 >= 1 && $1 <= 65535)); }
if ! valid_port "$PORT"; then
  echo "invalid VIEWER_PORT=$PORT (1-65535)" >&2
  exit 2
fi
# server/kb.ts derives the same default; exported so both sides agree when only VIEWER_PORT is set
export KB_PORT="${KB_PORT:-$((PORT + 1))}"
if ! valid_port "$KB_PORT" || [[ "$KB_PORT" == "$PORT" ]]; then
  echo "invalid KB_PORT=$KB_PORT (1-65535, different from VIEWER_PORT=$PORT)" >&2
  exit 2
fi

# Tell the viewer how it is supervised and where its log is (the admin panel's restart and log pages).
export VIEWER_SUPERVISOR=start.sh VIEWER_LOG_FILE="$LOG_FILE"

usage() {
  echo "usage: $0 start|stop|restart|status|admin-token" >&2
  exit 2
}

[[ $# -ge 1 ]] || usage
cmd=$1
case "$cmd" in
  start|stop|restart|status|admin-token|__supervise) ;;
  *) usage ;;
esac

mkdir -p "$DATA_DIR"

# Running and not a zombie.
pid_alive() {
  local pid=$1 stat
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  stat=$(cat "/proc/$pid/stat" 2>/dev/null) || return 1
  stat=${stat##*) }
  [[ "${stat%% *}" != [ZX] ]]
}

is_daemon() {
  local pid=$1 cmdline
  pid_alive "$pid" || return 1
  cmdline=$(tr '\0' ' ' 2>/dev/null <"/proc/$pid/cmdline") || return 1
  [[ "$cmdline" == *"$SELF __supervise"* ]]
}

read_pid() {
  if [[ -f "$PID_FILE" ]]; then
    tr -d ' \t\r\n' <"$PID_FILE" || true
  fi
}

port_listening() {
  local port=${1:-$PORT}
  if command -v ss >/dev/null 2>&1; then
    ss -ltn "sport = :$port" 2>/dev/null | grep -q ":$port"
  else
    (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null
  fi
}

wait_ports_free() {
  local i=0
  while { port_listening || port_listening "$KB_PORT"; } && ((i < STOP_TIMEOUT)); do
    sleep 1
    i=$((i + 1))
  done
}

rotate_log() {
  [[ -f "$LOG_FILE" ]] || return 0
  local size
  size=$(wc -c <"$LOG_FILE" | tr -d ' ')
  if [[ "${size:-0}" -ge "$LOG_MAX_BYTES" ]]; then
    # Copy then truncate: the daemon and vite keep writing through O_APPEND descriptors on this file.
    { cp -f "$LOG_FILE" "$LOG_FILE.1" && : >"$LOG_FILE"; } || echo "[start.sh] log rotation failed" >&2
  fi
}

stamp() { date '+%F %T'; }

do_status() {
  local pid
  pid=$(read_pid)
  if is_daemon "$pid"; then
    local web=listening kb=listening
    port_listening || web="not listening yet; see $LOG_FILE"
    port_listening "$KB_PORT" || kb="not listening (/kb, /mcp unavailable; see $LOG_FILE)"
    echo "viewer running (pid $pid, :$PORT $web; query service 127.0.0.1:$KB_PORT $kb)"
    return 0
  fi
  if port_listening; then
    echo "viewer not managed by start.sh, but :$PORT is in use (systemd unit, or a leftover vite?)"
  else
    echo "viewer not running"
  fi
  return 3
}

do_stop() {
  local pid i=0
  pid=$(read_pid)
  if ! is_daemon "$pid"; then
    rm -f "$PID_FILE"
    echo "viewer not running"
    return 0
  fi
  echo "stopping viewer (pid $pid)…"
  # setsid made the supervisor its own process group leader: signal vite and uv with it.
  kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  while pid_alive "$pid" && ((i < STOP_TIMEOUT)); do
    sleep 1
    i=$((i + 1))
  done
  if pid_alive "$pid"; then
    echo "viewer pid $pid did not exit in ${STOP_TIMEOUT}s; sending SIGKILL" >&2
    kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
    sleep 1
  fi
  rm -f "$PID_FILE"
  echo "stopped"
}

# Internal: the detached daemon (new session, stdout/stderr on LOG_FILE). Do not call directly.
do_supervise() {
  local child=0 rotator=0 sleeper=0 stopping=0 delay=$RESTART_DELAY started ec
  echo $$ >"$PID_FILE"

  cleanup() {
    set +e
    stopping=1
    ((sleeper > 0)) && kill "$sleeper" 2>/dev/null
    ((rotator > 0)) && kill "$rotator" 2>/dev/null
    if ((child > 0)) && pid_alive "$child"; then
      kill -TERM "$child" 2>/dev/null
      local i=0
      while pid_alive "$child" && ((i < STOP_TIMEOUT)); do
        sleep 1
        i=$((i + 1))
      done
      pid_alive "$child" && kill -KILL "$child" 2>/dev/null
    fi
    [[ "$(read_pid)" == "$$" ]] && rm -f "$PID_FILE"
    echo "[start.sh] $(stamp) supervisor $$ stopped"
    exit 0
  }
  trap cleanup TERM INT HUP

  # Foreground `sleep` would hold off the trap until it returns; waiting on a background one does not.
  nap() {
    sleep "$1" &
    sleeper=$!
    wait "$sleeper" || true
    sleeper=0
  }

  # Rotate on a timer so the log stays bounded while vite runs for weeks.
  (
    while sleep "$LOG_CHECK_SECS"; do
      pid_alive "$$" || exit 0
      rotate_log
    done
  ) &
  rotator=$!

  echo "[start.sh] $(stamp) supervisor pid $$, VIEWER_HOST=$VIEWER_HOST port=$PORT"
  while ((stopping == 0)); do
    rotate_log
    (cd "$ROOT/viewer" && exec "$VITE_BIN" preview) &
    child=$!
    started=$SECONDS
    echo "[start.sh] $(stamp) vite preview pid $child"
    ec=0
    wait "$child" || ec=$?
    child=0
    ((stopping == 0)) || break
    if ((SECONDS - started >= 60)); then
      delay=$RESTART_DELAY
    fi
    echo "[start.sh] $(stamp) vite exited (code $ec); restarting in ${delay}s" >&2
    nap "$delay"
    delay=$((delay * 2 > RESTART_MAX_DELAY ? RESTART_MAX_DELAY : delay * 2))
  done
}

do_start() {
  local pid i=0
  pid=$(read_pid)
  if is_daemon "$pid"; then
    do_status || true
    return 0
  fi
  rm -f "$PID_FILE"

  if [[ ! -f "$VITE_BIN" ]]; then
    echo "vite not found at $VITE_BIN; run ./update.sh --no-pull --no-restart first" >&2
    exit 1
  fi
  if ! node_ok; then
    echo "node not found on PATH or through nvm (need Node.js >= 22.13); ./update.sh installs it with nvm" >&2
    exit 1
  fi
  if ! command -v setsid >/dev/null 2>&1; then
    echo "setsid not found (need util-linux); cannot detach from the terminal" >&2
    exit 1
  fi
  if ! command -v uv >/dev/null 2>&1; then
    echo "warning: uv not on PATH; /kb and /mcp will be unavailable until it is" >&2
  fi
  if port_listening; then
    echo ":$PORT is already in use by a process start.sh does not manage" >&2
    echo "(systemd unit apdm-viewer, or a vite left behind?); stop it first" >&2
    exit 1
  fi
  # The Vite plugin would proxy to whatever answers there, e.g. a query service left over from older code.
  if port_listening "$KB_PORT"; then
    echo "query service port 127.0.0.1:$KB_PORT is already in use; stop that process or set KB_PORT" >&2
    exit 1
  fi

  rotate_log
  # Through bash so the exec bit does not matter; is_daemon matches this command line.
  setsid bash "$SELF" __supervise </dev/null >>"$LOG_FILE" 2>&1 &
  while ((i < 50)); do
    pid=$(read_pid)
    if is_daemon "$pid"; then
      echo "viewer started (pid $pid)"
      echo "  log: $LOG_FILE"
      echo "  open http://<host>:$PORT/  (set VIEWER_ALLOWED_HOSTS when using a hostname)"
      return 0
    fi
    sleep 0.1
    i=$((i + 1))
  done
  echo "failed to start; last log lines:" >&2
  tail -n 40 "$LOG_FILE" 2>/dev/null || true
  rm -f "$PID_FILE"
  exit 1
}

do_restart() {
  do_stop
  wait_ports_free
  do_start
}

do_admin_token() {
  node_ok || { echo "node not found (need Node.js >= 22.13)" >&2; exit 1; }
  node --experimental-strip-types --no-warnings "$ROOT/viewer/server/access.ts" admin-token "$DATA_DIR"
}

case "$cmd" in
  start) do_start ;;
  stop) do_stop ;;
  restart) do_restart ;;
  status) do_status ;;
  admin-token) do_admin_token ;;
  __supervise) do_supervise ;;
esac
