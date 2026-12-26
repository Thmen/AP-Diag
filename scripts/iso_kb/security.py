"""Access control and audit for the query service.

Tokens are issued in the viewer's admin panel (viewer/ADMIN_PANEL_DESIGN.md) and stored by the viewer in
<state>/access.sqlite (only sha256 hashes). This service opens that file read-only and accepts tokens of any role
(reader, annotator, admin) that are neither revoked nor expired; the admin routes need the admin role.
Successful checks are cached for 30 seconds, so a revocation reaches this service within that time.

Limits:
  - 8 failed token checks within 10 minutes lock the source IP for 10 minutes (as the viewer API does);
  - requests per minute and characters of returned content per China calendar day are counted per token, using the
    token's own values when set, else KB_RATE_PER_MIN (default 240) and KB_DAILY_CHARS (default 2 000 000).
Audit: <state>/kb.sqlite, one row per request (who, which token, what, how much), kept 180 days; returned text is
not stored.
"""

from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import threading
import time
from collections import deque
from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable

from . import context
from .store import KbError

FAILS_BEFORE_LOCK = 8
FAIL_WINDOW_S = 600
LOCK_S = 600
CACHE_S = 30
KEEP_DAYS = 180
ARGS_MAX = 500
CHINA = timezone(timedelta(hours=8))
ACCESS_SCHEMA_VERSION = 1  # viewer/server/access.ts SCHEMA_VERSION
ROLES = ("reader", "annotator", "admin")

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
"""
AUDIT_SCHEMA_VERSION = 2  # v2: token_id (the token that made the request; NULL when refused before a token matched)


def _env_int(name: str, default: int) -> int:
    v = os.environ.get(name, "").strip()
    return int(v) if v else default


@dataclass(frozen=True)
class Principal:
    token_id: int
    role: str
    label: str
    group: str
    rate_per_min: int | None
    daily_chars: int | None
    expires_at: str | None


class AccessStore:
    """Read-only view of the viewer's token table. A fresh connection per lookup, so a restored or replaced file is
    picked up at once; lookups are rare enough (cache in front) for that to cost nothing."""

    def __init__(self, path: Path):
        self.path = path
        self._cache: dict[str, tuple[Principal, float]] = {}
        self._lock = threading.Lock()

    def check(self) -> str | None:
        """Why tokens cannot be checked, or None when the file is usable."""
        if not self.path.exists():
            return f"口令库 {self.path} 不存在：先启动阅读器（它会创建口令库和初始管理员口令）"
        try:
            con = sqlite3.connect(f"file:{self.path}?mode=ro", uri=True, timeout=3)
            try:
                v = con.execute("PRAGMA user_version").fetchone()[0]
            finally:
                con.close()
        except sqlite3.Error as e:
            return f"无法读取口令库 {self.path}：{e}"
        if v != ACCESS_SCHEMA_VERSION:
            return f"口令库版本 {v} 与查询服务（{ACCESS_SCHEMA_VERSION}）不一致：阅读器和查询服务需要同时升级"
        return None

    def lookup(self, token: str) -> Principal | None:
        if not (8 <= len(token) <= 200):
            return None
        digest = hashlib.sha256(token.encode()).hexdigest()
        now = time.monotonic()
        iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        with self._lock:
            hit = self._cache.get(digest)
            if hit and hit[1] > now and not (hit[0].expires_at and hit[0].expires_at <= iso):
                return hit[0]
        try:
            con = sqlite3.connect(f"file:{self.path}?mode=ro", uri=True, timeout=3)
            try:
                row = con.execute(
                    "SELECT t.id, t.role, t.label, g.name, t.rate_per_min, t.daily_chars, t.expires_at, t.disabled_at "
                    "FROM tokens t JOIN groups g ON g.id = t.group_id WHERE t.hash = ?",
                    (digest,),
                ).fetchone()
            finally:
                con.close()
        except sqlite3.Error:
            return None
        if not row or row[7] or row[1] not in ROLES or (row[6] and row[6] <= iso):
            with self._lock:
                self._cache.pop(digest, None)
            return None
        p = Principal(int(row[0]), row[1], row[2], row[3], row[4], row[5], row[6])
        with self._lock:
            self._cache[digest] = (p, now + CACHE_S)
        return p


class Security:
    def __init__(self, state_dir: Path, *, access_path: Path | None = None, rate_per_min: int | None = None,
                 daily_chars: int | None = None, db_path: Path | None = None):
        self.rate_per_min = rate_per_min if rate_per_min is not None else _env_int("KB_RATE_PER_MIN", 240)
        self.daily_chars = daily_chars if daily_chars is not None else _env_int("KB_DAILY_CHARS", 2_000_000)
        self.access = AccessStore(access_path or Path(os.environ.get("VIEWER_ACCESS_DB") or state_dir / "access.sqlite"))
        path = db_path or Path(os.environ.get("KB_DB") or state_dir / "kb.sqlite")
        path.parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.execute("PRAGMA journal_mode = WAL")
        self._db.executescript(SCHEMA)
        cols = {r[1] for r in self._db.execute("PRAGMA table_info(requests)")}
        if "token_id" not in cols:
            self._db.execute("ALTER TABLE requests ADD COLUMN token_id INTEGER")
        self._db.execute("CREATE INDEX IF NOT EXISTS ix_requests_token ON requests (day, token_id)")
        self._db.execute(f"PRAGMA user_version = {AUDIT_SCHEMA_VERSION}")
        self._db.commit()
        self._lock = threading.Lock()
        self._fails: dict[str, deque[float]] = {}
        self._locked: dict[str, float] = {}
        self._hits: dict[int, deque[float]] = {}
        self._purged_day = ""
        self.db_path = path

    # ------------------------------------------------------------------ admission

    def admit(self, ip: str, authorization: str | None) -> Principal:
        """The token's principal; raises KbError (401 / 429) when the request must not go further."""
        now = time.monotonic()
        with self._lock:
            until = self._locked.get(ip, 0)
            if until > now:
                raise KbError("locked", "口令错误次数过多，请稍后再试", 429, headers={"Retry-After": str(int(until - now) + 1)})
        auth = authorization or ""
        given = auth.removeprefix("Bearer ").strip() if auth.startswith("Bearer ") else ""
        who = self.access.lookup(given) if given else None
        with self._lock:
            if who is None:
                fails = self._fails.setdefault(ip, deque())
                fails.append(now)
                while fails and now - fails[0] > FAIL_WINDOW_S:
                    fails.popleft()
                if len(fails) >= FAILS_BEFORE_LOCK:
                    self._locked[ip] = now + LOCK_S
                    fails.clear()
                raise KbError("unauthorized", "需要有效的口令：Authorization: Bearer <口令>（在阅读器管理面板签发）", 401,
                              headers={"WWW-Authenticate": "Bearer"})
            limit = who.rate_per_min or self.rate_per_min
            hits = self._hits.setdefault(who.token_id, deque())
            while hits and now - hits[0] > 60:
                hits.popleft()
            if len(hits) >= limit:
                raise KbError("rate_limited", f"请求过于频繁（这个口令每分钟最多 {limit} 次）", 429, headers={"Retry-After": "60"})
            hits.append(now)
        return who

    # ------------------------------------------------------------------ admin: lockouts

    def locks(self) -> dict:
        now = time.monotonic()
        with self._lock:
            locked = [{"ip": ip, "lockedFor": int(u - now) + 1} for ip, u in self._locked.items() if u > now]
            failing = [{"ip": ip, "recentFailures": len([t for t in f if now - t <= FAIL_WINDOW_S])} for ip, f in self._fails.items()]
            busy = [{"tokenId": tid, "lastMinute": len([t for t in h if now - t <= 60])} for tid, h in self._hits.items()]
        return {
            "locked": sorted(locked, key=lambda x: -x["lockedFor"]),
            "failing": [x for x in failing if x["recentFailures"]],
            "busyTokens": sorted([x for x in busy if x["lastMinute"]], key=lambda x: -x["lastMinute"])[:20],
            "ratePerMin": self.rate_per_min,
        }

    def unlock(self, ip: str) -> bool:
        with self._lock:
            had = ip in self._locked or ip in self._fails
            self._locked.pop(ip, None)
            self._fails.pop(ip, None)
        return had

    # ------------------------------------------------------------------ quota and audit

    @staticmethod
    def _day(now: datetime) -> str:
        return now.astimezone(CHINA).strftime("%Y-%m-%d")

    def used_today(self, token_id: int) -> int:
        day = self._day(datetime.now(timezone.utc))
        with self._lock:
            row = self._db.execute("SELECT COALESCE(SUM(chars), 0) FROM requests WHERE day = ? AND token_id = ?", (day, token_id)).fetchone()
        return int(row[0])

    def audit(self, *, ip: str, iface: str, tool: str, args: dict | None, status: str, chars: int = 0,
              ms: int | None = None, user_agent: str = "", token_id: int | None = None) -> None:
        now = datetime.now(timezone.utc)
        day = self._day(now)
        a = json.dumps(args, ensure_ascii=False)[:ARGS_MAX] if args else None
        with self._lock:
            self._db.execute(
                "INSERT INTO requests (at, day, source_ip, iface, tool, args, status, chars, ms, user_agent, token_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (now.isoformat(timespec="seconds"), day, ip, iface, tool, a, status, chars, ms, user_agent[:200], token_id),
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
        audit = dict(ip=info.ip, iface=info.iface, tool=tool, args=log_args, user_agent=info.user_agent, token_id=info.token_id)
        limit = info.daily_chars or self.daily_chars
        used = self.used_today(info.token_id) if info.token_id is not None else 0
        if used >= limit:
            self.audit(**audit, status="quota_exceeded")
            raise KbError("quota_exceeded", f"这个口令今日返回内容已达上限（{limit} 字符），次日（北京时间）恢复", 429)
        t0 = time.perf_counter()
        try:
            result = fn()
        except KbError as e:
            self.audit(**audit, status=e.code, ms=int((time.perf_counter() - t0) * 1000))
            raise
        chars = len(json.dumps(result, ensure_ascii=False))
        ms = int((time.perf_counter() - t0) * 1000)
        if used + chars > limit:
            self.audit(**audit, status="quota_exceeded", ms=ms)
            raise KbError("quota_exceeded", f"本次结果会超出这个口令今日上限（已用 {used} / {limit} 字符），次日恢复", 429)
        self.audit(**audit, status="ok", chars=chars, ms=ms)
        return result


def bind_principal(who: Principal):
    """Adds the token to the request context (for quota and audit) and returns the context token to reset."""
    return context.bind(replace(context.current(), token_id=who.token_id, role=who.role, daily_chars=who.daily_chars))
