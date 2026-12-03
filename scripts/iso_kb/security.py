"""Access control and audit for the query service.

Token: one shared token (KB_TOKEN, else <state>/kb-token.txt, generated on first start), separate from the
annotation token. Because the token is shared, limits are counted per source IP:
  - 8 failed token checks within 10 minutes lock the IP for 10 minutes (as the annotation API does);
  - KB_RATE_PER_MIN requests per minute (default 60);
  - KB_DAILY_CHARS characters of returned content per China calendar day (default 500 000).
Audit: <state>/kb.sqlite, one row per request (who, what, how much), kept 180 days; returned text is not stored.
"""

from __future__ import annotations

import hmac
import json
import os
import secrets
import sqlite3
import threading
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable

from . import context
from .store import KbError

FAILS_BEFORE_LOCK = 8
FAIL_WINDOW_S = 600
LOCK_S = 600
KEEP_DAYS = 180
ARGS_MAX = 500
CHINA = timezone(timedelta(hours=8))

SCHEMA = """
CREATE TABLE IF NOT EXISTS requests (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT    NOT NULL,              -- UTC, ISO 8601
  day        TEXT    NOT NULL,              -- calendar day in China (UTC+8), for the daily quota
  source_ip  TEXT    NOT NULL,
  iface      TEXT    NOT NULL,              -- rest | mcp
  tool       TEXT    NOT NULL,              -- tool name, or the path for refused requests
  args       TEXT,                          -- JSON arguments, cut to 500 characters
  status     TEXT    NOT NULL,              -- ok | an error code | unauthorized | locked | rate_limited | quota_exceeded
  chars      INTEGER NOT NULL DEFAULT 0,    -- characters of content returned
  ms         INTEGER,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS ix_requests_quota ON requests (day, source_ip);
CREATE INDEX IF NOT EXISTS ix_requests_at ON requests (at);
PRAGMA user_version = 1;
"""


def _env_int(name: str, default: int) -> int:
    v = os.environ.get(name, "").strip()
    return int(v) if v else default


def load_token(state_dir: Path) -> tuple[str, str, bool]:
    """(token, where it came from, newly created)."""
    env = os.environ.get("KB_TOKEN", "").strip()
    if env:
        if len(env) < 8:
            raise SystemExit("KB_TOKEN must be at least 8 characters")
        return env, "环境变量 KB_TOKEN", False
    f = state_dir / "kb-token.txt"
    if f.exists() and len(t := f.read_text(encoding="utf-8").strip()) >= 16:
        return t, str(f), False
    state_dir.mkdir(parents=True, exist_ok=True)
    t = secrets.token_urlsafe(24)
    f.write_text(t + "\n", encoding="utf-8")
    return t, str(f), True


class Security:
    def __init__(self, state_dir: Path, token: str, *, rate_per_min: int | None = None,
                 daily_chars: int | None = None, db_path: Path | None = None):
        self.token = token
        self.rate_per_min = rate_per_min if rate_per_min is not None else _env_int("KB_RATE_PER_MIN", 60)
        self.daily_chars = daily_chars if daily_chars is not None else _env_int("KB_DAILY_CHARS", 500_000)
        path = db_path or Path(os.environ.get("KB_DB") or state_dir / "kb.sqlite")
        path.parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.execute("PRAGMA journal_mode = WAL")
        self._db.executescript(SCHEMA)
        self._lock = threading.Lock()
        self._fails: dict[str, deque[float]] = {}
        self._locked: dict[str, float] = {}
        self._hits: dict[str, deque[float]] = {}
        self._purged_day = ""
        self.db_path = path

    # ------------------------------------------------------------------ admission

    def admit(self, ip: str, authorization: str | None) -> None:
        """Raises KbError (401 / 429) when the request must not go further."""
        now = time.monotonic()
        with self._lock:
            until = self._locked.get(ip, 0)
            if until > now:
                raise KbError("locked", "令牌错误次数过多，请稍后再试", 429, headers={"Retry-After": str(int(until - now) + 1)})
            given = (authorization or "").removeprefix("Bearer ").strip() if (authorization or "").startswith("Bearer ") else ""
            if not given or not hmac.compare_digest(given.encode(), self.token.encode()):
                fails = self._fails.setdefault(ip, deque())
                fails.append(now)
                while fails and now - fails[0] > FAIL_WINDOW_S:
                    fails.popleft()
                if len(fails) >= FAILS_BEFORE_LOCK:
                    self._locked[ip] = now + LOCK_S
                    fails.clear()
                raise KbError("unauthorized", "需要有效的访问令牌：Authorization: Bearer <令牌>", 401,
                              headers={"WWW-Authenticate": "Bearer"})
            hits = self._hits.setdefault(ip, deque())
            while hits and now - hits[0] > 60:
                hits.popleft()
            if len(hits) >= self.rate_per_min:
                raise KbError("rate_limited", f"请求过于频繁（每分钟最多 {self.rate_per_min} 次）", 429, headers={"Retry-After": "60"})
            hits.append(now)

    # ------------------------------------------------------------------ quota and audit

    @staticmethod
    def _day(now: datetime) -> str:
        return now.astimezone(CHINA).strftime("%Y-%m-%d")

    def used_today(self, ip: str) -> int:
        day = self._day(datetime.now(timezone.utc))
        with self._lock:
            row = self._db.execute("SELECT COALESCE(SUM(chars), 0) FROM requests WHERE day = ? AND source_ip = ?", (day, ip)).fetchone()
        return int(row[0])

    def audit(self, *, ip: str, iface: str, tool: str, args: dict | None, status: str, chars: int = 0,
              ms: int | None = None, user_agent: str = "") -> None:
        now = datetime.now(timezone.utc)
        day = self._day(now)
        a = json.dumps(args, ensure_ascii=False)[:ARGS_MAX] if args else None
        with self._lock:
            self._db.execute(
                "INSERT INTO requests (at, day, source_ip, iface, tool, args, status, chars, ms, user_agent) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (now.isoformat(timespec="seconds"), day, ip, iface, tool, a, status, chars, ms, user_agent[:200]),
            )
            if day != self._purged_day:
                cut = (now - timedelta(days=KEEP_DAYS)).isoformat(timespec="seconds")
                self._db.execute("DELETE FROM requests WHERE at < ?", (cut,))
                self._purged_day = day
            self._db.commit()

    def run(self, tool: str, args: dict, fn: Callable[[], dict]) -> dict:
        """Run one query for the current request: daily quota, then the call, then the audit row."""
        info = context.current()
        log_args = {k: v for k, v in args.items() if v is not None}
        used = self.used_today(info.ip)
        if used >= self.daily_chars:
            self.audit(ip=info.ip, iface=info.iface, tool=tool, args=log_args, status="quota_exceeded", user_agent=info.user_agent)
            raise KbError("quota_exceeded", f"今日返回内容已达上限（{self.daily_chars} 字符），次日（北京时间）恢复", 429)
        t0 = time.perf_counter()
        try:
            result = fn()
        except KbError as e:
            self.audit(ip=info.ip, iface=info.iface, tool=tool, args=log_args, status=e.code,
                       ms=int((time.perf_counter() - t0) * 1000), user_agent=info.user_agent)
            raise
        chars = len(json.dumps(result, ensure_ascii=False))
        ms = int((time.perf_counter() - t0) * 1000)
        if used + chars > self.daily_chars:
            self.audit(ip=info.ip, iface=info.iface, tool=tool, args=log_args, status="quota_exceeded", ms=ms, user_agent=info.user_agent)
            raise KbError("quota_exceeded", f"本次结果会超出今日上限（已用 {used} / {self.daily_chars} 字符），次日恢复", 429)
        self.audit(ip=info.ip, iface=info.iface, tool=tool, args=log_args, status="ok", chars=chars, ms=ms, user_agent=info.user_agent)
        return result
