"""Per-request facts set by the guard middleware and read by the store and the audit log.

A context variable, because MCP tools and FastAPI sync endpoints both run in worker threads
started from the request (anyio copies the context into them).
"""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass


@dataclass(frozen=True)
class RequestInfo:
    ip: str = "local"
    base_url: str = ""  # e.g. http://10.24.1.2:5180, used for viewer links and image URLs
    iface: str = "local"  # rest | mcp | local
    user_agent: str = ""
    token_id: int | None = None  # set by the guard once the token checked out
    role: str | None = None
    daily_chars: int | None = None  # the token's own quota; None = service default


_current: ContextVar[RequestInfo] = ContextVar("iso_kb_request", default=RequestInfo())


def current() -> RequestInfo:
    return _current.get()


def bind(info: RequestInfo):
    return _current.set(info)


def reset(token) -> None:
    _current.reset(token)
