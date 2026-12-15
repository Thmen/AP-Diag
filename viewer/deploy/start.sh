#!/usr/bin/env bash
# Manage the viewer without systemd (containers / hosts with no unit installed).
#   ./start.sh start|stop|restart|status
#
# start detaches from the calling terminal (setsid + closed fds) so SSH / kubectl exec
# can exit without killing the process. PID and logs live under viewer/data/ (same
# directory as sqlite / tokens — keep that volume persistent).
#
# The daemon is a small supervise loop around `vite preview`; the query service on
# :5181 is still spawned by the Vite plugin. SIGTERM to the daemon is forwarded to
# vite so kb.ts can stop the uv child.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

DATA_DIR="${VIEWER_DATA_DIR:-$ROOT/viewer/data}"
PID_FILE="${VIEWER_PID_FILE:-$DATA_DIR/viewer.pid}"
LOG_FILE="${VIEWER_LOG_FILE:-$DATA_DIR/viewer.log}"
LOG_MAX_BYTES="${VIEWER_LOG_MAX_BYTES:-10485760}" # 10 MiB; keep one rotated copy (.1)
RESTART_DELAY="${VIEWER_RESTART_DELAY:-3}"
STOP_TIMEOUT="${VIEWER_STOP_TIMEOUT:-15}"
PORT="${VIEWER_PORT:-5180}"
VITE_BIN="${VITE_BIN:-$ROOT/viewer/node_modules/.bin/vite}"

# Ensure LAN bind when started via this script (systemd unit sets the same).
export VIEWER_HOST="${VIEWER_HOST:-0.0.0.0}"

usage() {
  echo "usage: $0 start|stop|restart|status" >&2
  exit 2
}

[[ $# -ge 1 ]] || usage
cmd=$1
shift || true
case "$cmd" in
  start|stop|restart|status|__supervise) ;;
  *) usage ;;
esac

mkdir -p "$DATA_DIR"

is_pid_running() {
  local pid=$1
  [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null
}

read_pid() {
  if [[ -f "$PID_FILE" ]]; then
    tr -d ' \t\r\n' <"$PID_FILE" || true
  fi
}

port_listening() {
  if command -v ss >/dev/null 2>&1; then
    ss -ltn "sport = :$PORT" 2>/dev/null | grep -q ":$PORT"
  elif command -v curl >/dev/null 2>&1; then
    curl -sS -o /dev/null --connect-timeout 1 "http://127.0.0.1:$PORT/" 2>/dev/null
  else
    return 1
  fi
}

rotate_log() {
  [[ -f "$LOG_FILE" ]] || return 0
  local size
  size=$(wc -c <"$LOG_FILE" | tr -d ' ')
  if [[ "${size:-0}" -ge "$LOG_MAX_BYTES" ]]; then
    mv -f "$LOG_FILE" "${LOG_FILE}.1"
  fi
}

stop_pid_tree() {
  local pid=$1
  is_pid_running "$pid" || return 0
  # Negative PID: signal the whole process group (setsid makes the supervise pid the PGID).
  kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  local i=0
  while is_pid_running "$pid" && [[ $i -lt $STOP_TIMEOUT ]]; do
    sleep 1
    i=$((i + 1))
  done
  if is_pid_running "$pid"; then
    echo "viewer pid $pid did not exit in ${STOP_TIMEOUT}s; sending SIGKILL" >&2
    kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
    sleep 1
  fi
}

do_status() {
  local pid
  pid=$(read_pid)
  if is_pid_running "$pid"; then
    if port_listening; then
      echo "viewer running (pid $pid, :$PORT listening)"
    else
      echo "viewer running (pid $pid, :$PORT not listening yet or unreachable)"
    fi
    return 0
  fi
  if [[ -n "${pid:-}" ]]; then
    echo "viewer not running (stale pid file: $pid)"
    return 3
  fi
  echo "viewer not running"
  return 3
}

do_stop() {
  local pid
  pid=$(read_pid)
  if ! is_pid_running "$pid"; then
    rm -f "$PID_FILE"
    echo "viewer not running"
    return 0
  fi
  echo "stopping viewer (pid $pid)…"
  stop_pid_tree "$pid"
  rm -f "$PID_FILE"
  echo "stopped"
}

# Internal: runs as the detached daemon (new session). Do not call directly.
do_supervise() {
  local child=0 stopping=0
  # Record the real daemon pid after setsid (more reliable than $! from the parent).
  echo $$ >"$PID_FILE"

  cleanup() {
    stopping=1
    if [[ "$child" -gt 0 ]] && is_pid_running "$child"; then
      kill -TERM "$child" 2>/dev/null || true
      local i=0
      while is_pid_running "$child" && [[ $i -lt $STOP_TIMEOUT ]]; do
        sleep 1
        i=$((i + 1))
      done
      is_pid_running "$child" && kill -KILL "$child" 2>/dev/null || true
    fi
    rm -f "$PID_FILE"
    exit 0
  }
  trap cleanup TERM INT HUP

  if [[ ! -x "$VITE_BIN" && ! -f "$VITE_BIN" ]]; then
    echo "vite not found at $VITE_BIN; run ./update.sh --no-restart first" >&2
    exit 1
  fi

  echo "[start.sh] supervise started (pid $$) VIEWER_HOST=$VIEWER_HOST port=$PORT"
  while [[ "$stopping" -eq 0 ]]; do
    rotate_log
    (
      cd "$ROOT/viewer"
      exec "$VITE_BIN" preview
    ) &
    child=$!
    echo "[start.sh] vite preview pid $child"
    set +e
    wait "$child"
    local ec=$?
    set -e
    child=0
    if [[ "$stopping" -ne 0 ]]; then
      break
    fi
    echo "[start.sh] vite exited (code $ec); restarting in ${RESTART_DELAY}s" >&2
    sleep "$RESTART_DELAY"
  done
}

do_start() {
  local pid
  pid=$(read_pid)
  if is_pid_running "$pid"; then
    echo "viewer already running (pid $pid)"
    do_status || true
    return 0
  fi
  rm -f "$PID_FILE"
  chmod +x "$ROOT/start.sh" 2>/dev/null || true

  if [[ ! -f "$VITE_BIN" ]]; then
    echo "vite not found at $VITE_BIN; run ./update.sh --no-pull --no-restart first" >&2
    exit 1
  fi
  if ! command -v setsid >/dev/null 2>&1; then
    echo "setsid not found (need util-linux); cannot detach from the terminal" >&2
    exit 1
  fi
  if ! command -v uv >/dev/null 2>&1; then
    echo "warning: uv not on PATH; /kb and /mcp will be unavailable until it is" >&2
  fi

  rotate_log
  # New session, no controlling tty; stdin from /dev/null; logs to file.
  # The supervise process writes PID_FILE with its own $$ after start.
  setsid "$ROOT/start.sh" __supervise </dev/null >>"$LOG_FILE" 2>&1 &
  local i=0
  while [[ $i -lt 50 ]]; do
    pid=$(read_pid)
    if is_pid_running "$pid"; then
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
  do_stop || true
  # Brief wait so :5180 / :5181 can be released after vite/kb teardown.
  sleep 1
  do_start
}

case "$cmd" in
  start) do_start ;;
  stop) do_stop ;;
  restart) do_restart ;;
  status) do_status ;;
  __supervise) do_supervise ;;
esac
