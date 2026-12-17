"""ASGI app: FastAPI (REST under /kb) with the MCP Streamable HTTP app mounted at /mcp, behind one guard.

The service listens on loopback and is reached through the viewer's Vite proxy (viewer/vite.config.ts), so:
  - the client IP is the last X-Forwarded-For entry (the proxy appends the real peer), trusted only from loopback;
  - host checking (DNS rebinding) is done by Vite's allowedHosts, so the MCP SDK's own Host / Origin check is off;
  - links in results use KB_PUBLIC_URL if set, else the Host the client used (X-Forwarded-Host / Host).
"""

from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse
from mcp.server.transport_security import TransportSecuritySettings

from . import context
from .api import health_router, rest_router
from .mcp_server import build_mcp
from .security import Security, bind_principal
from .store import KbError, Store

MCP_BODY_LIMIT = 64 * 1024
LOOPBACK = {"127.0.0.1", "::1", "localhost"}


def _header(scope, name: bytes) -> str:
    for k, v in scope.get("headers", []):
        if k == name:
            return v.decode("latin-1")
    return ""


def _client_ip(scope) -> str:
    peer = (scope.get("client") or ("unknown", 0))[0]
    peer = peer.removeprefix("::ffff:")
    if peer in LOOPBACK:
        fwd = _header(scope, b"x-forwarded-for")
        if fwd:
            return fwd.split(",")[-1].strip().removeprefix("::ffff:") or peer
    return peer


def _base_url(scope, public_url: str | None) -> str:
    if public_url:
        return public_url.rstrip("/")
    host = _header(scope, b"x-forwarded-host").split(",")[0].strip() or _header(scope, b"host")
    proto = _header(scope, b"x-forwarded-proto").split(",")[0].strip() or "http"
    return f"{proto}://{host}" if host else ""


class Guard:
    """Pure ASGI middleware (streaming-safe): request facts into the context, token and rate checks on /kb/v1,
    /kb/admin and /mcp; the admin routes also need the admin role."""

    def __init__(self, app, sec: Security, public_url: str | None):
        self.app = app
        self.sec = sec
        self.public_url = public_url

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope.get("path", "")
        iface = "mcp" if path == "/mcp" or path.startswith("/mcp/") else "rest"
        info = context.RequestInfo(
            ip=_client_ip(scope), base_url=_base_url(scope, self.public_url), iface=iface,
            user_agent=_header(scope, b"user-agent"),
        )
        token = context.bind(info)
        try:
            if iface == "mcp" or path.startswith("/kb/v1") or path.startswith("/kb/admin"):
                try:
                    who = self.sec.admit(info.ip, _header(scope, b"authorization"))
                    if path.startswith("/kb/admin") and who.role != "admin":
                        raise KbError("forbidden", "需要管理员口令", 403)
                except KbError as e:
                    self.sec.audit(ip=info.ip, iface=iface, tool=path, args=None, status=e.code, user_agent=info.user_agent)
                    return await _send_error(send, e)
                inner = bind_principal(who)
                try:
                    return await self.app(scope, receive, send)
                finally:
                    context.reset(inner)
            await self.app(scope, receive, send)
        finally:
            context.reset(token)


async def _send_error(send, e: KbError) -> None:
    body = json.dumps({"error": e.as_dict()}, ensure_ascii=False).encode()
    headers = [(b"content-type", b"application/json; charset=utf-8"), (b"content-length", str(len(body)).encode())]
    headers += [(k.lower().encode(), v.encode()) for k, v in e.headers.items()]
    await send({"type": "http.response.start", "status": e.status, "headers": headers})
    await send({"type": "http.response.body", "body": body})


def create_app(store: Store, sec: Security, public_url: str | None = None):
    public_url = public_url if public_url is not None else os.environ.get("KB_PUBLIC_URL") or None
    mcp = build_mcp(store, sec)
    mcp_app = mcp.streamable_http_app(
        streamable_http_path="/mcp",
        stateless_http=True,
        json_response=True,
        max_request_body_size=MCP_BODY_LIMIT,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    @asynccontextmanager
    async def lifespan(_app):
        async with mcp.session_manager.run():
            yield

    api = FastAPI(
        title="ISO 诊断规范查询服务（iso-kb）",
        description="ISO 14229-1:2020 / ISO 13400-2:2019 授权副本的只读查询。权威内容为英文原文；仅限受控局域网使用。",
        version="1.0",
        lifespan=lifespan,
        docs_url="/kb/docs",
        redoc_url=None,
        openapi_url="/kb/openapi.json",
    )

    @api.exception_handler(KbError)
    async def kb_error(_req: Request, e: KbError):
        return JSONResponse({"error": e.as_dict()}, status_code=e.status, headers=e.headers)

    api.include_router(health_router(store))
    api.include_router(rest_router(store, sec))
    api.include_router(admin_router(sec))
    api.mount("/", mcp_app)
    return Guard(api, sec, public_url)


def admin_router(sec: Security) -> APIRouter:
    """Lockouts and busy tokens, for the viewer's admin panel (the guard has already required an admin token)."""
    r = APIRouter(prefix="/kb/admin", include_in_schema=False)

    @r.get("/locks")
    def locks() -> dict:
        return sec.locks()

    @r.delete("/locks/{ip}")
    def unlock(ip: str) -> dict:
        return {"unlocked": sec.unlock(ip)}

    return r
