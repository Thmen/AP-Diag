"""HTTP behaviour: tokens from the viewer's access.sqlite, roles, lockout, per-token rate limit and quota, audit, and the MCP endpoint."""

import hashlib
import json
import sqlite3

import pytest
from starlette.testclient import TestClient

from iso_kb.app import create_app
from iso_kb.security import ACCESS_SCHEMA_VERSION, FAILS_BEFORE_LOCK, Security

TOKEN = "ivw_reader-token-0000000000000000"
ADMIN = "ivw_admin-token-00000000000000000"
OTHER = "ivw_other-token-00000000000000000"
SMALL = "ivw_small-quota-00000000000000000"
REVOKED = "ivw_revoked-token-000000000000000"
EXPIRED = "ivw_expired-token-000000000000000"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
MCP_HEADERS = {**AUTH, "Accept": "application/json, text/event-stream", "Content-Type": "application/json",
               "MCP-Protocol-Version": "2025-06-18"}

# The columns the query service reads; the full table is created by viewer/server/access.ts.
ACCESS_SQL = """
CREATE TABLE groups (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, note TEXT, created_at TEXT NOT NULL, deleted_at TEXT);
CREATE TABLE tokens (id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL, holder TEXT, role TEXT NOT NULL, label TEXT NOT NULL,
  prefix TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, daily_chars INTEGER, rate_per_min INTEGER, expires_at TEXT,
  disabled_at TEXT, created_at TEXT NOT NULL, created_by INTEGER, last_used_at TEXT, last_used_ip TEXT);
"""


def make_access(path):
    con = sqlite3.connect(path)
    con.executescript(ACCESS_SQL)
    con.execute(f"PRAGMA user_version = {ACCESS_SCHEMA_VERSION}")
    con.execute("INSERT INTO groups VALUES (1, 'UDS 组', NULL, '2026-01-01T00:00:00.000Z', NULL)")
    rows = [
        (1, TOKEN, "reader", None, None, None, None),
        (2, ADMIN, "admin", None, None, None, None),
        (3, OTHER, "annotator", None, None, None, None),
        (4, SMALL, "reader", 3000, 2, None, None),
        (5, REVOKED, "reader", None, None, None, "2026-01-02T00:00:00.000Z"),
        (6, EXPIRED, "reader", None, None, "2020-01-01T00:00:00.000Z", None),
    ]
    for tid, secret, role, daily, rate, expires, disabled in rows:
        con.execute(
            "INSERT INTO tokens (id, group_id, holder, role, label, prefix, hash, daily_chars, rate_per_min, expires_at, disabled_at, created_at)"
            " VALUES (?, 1, NULL, ?, ?, ?, ?, ?, ?, ?, ?, '2026-01-01T00:00:00.000Z')",
            (tid, role, f"t{tid}", secret[:8], hashlib.sha256(secret.encode()).hexdigest(), daily, rate, expires, disabled),
        )
    con.commit()
    con.close()


def make(store, tmp_path, *, peer="127.0.0.1", **kw):
    make_access(tmp_path / "access.sqlite")
    sec = Security(tmp_path, access_path=tmp_path / "access.sqlite", db_path=tmp_path / "kb.sqlite", **kw)
    # Peer on loopback, as when the viewer's Vite proxy forwards the request.
    return sec, TestClient(create_app(store, sec, public_url="http://viewer.test:5180"), client=(peer, 50000))


@pytest.fixture
def client(store, tmp_path):
    sec, c = make(store, tmp_path, rate_per_min=1000, daily_chars=10_000_000)
    with c:
        yield sec, c


def rows(sec):
    return sqlite3.connect(sec.db_path).execute("SELECT tool, status, chars, source_ip, token_id FROM requests ORDER BY id").fetchall()


def test_health_is_open(client):
    _, c = client
    r = c.get("/kb/health")
    assert r.status_code == 200 and r.json()["service"] == "iso-kb"


def test_token_required(client):
    sec, c = client
    assert c.get("/kb/v1/specs").status_code == 401
    assert c.get("/kb/v1/specs", headers={"Authorization": "Bearer wrong-token"}).status_code == 401
    r = c.get("/kb/v1/specs", headers=AUTH)
    assert r.status_code == 200 and r.json()["specs"]
    assert [(x[1], x[4]) for x in rows(sec)] == [("unauthorized", None), ("unauthorized", None), ("ok", 1)]


@pytest.mark.parametrize("secret", [REVOKED, EXPIRED])
def test_revoked_and_expired_tokens_refused(client, secret):
    _, c = client
    assert c.get("/kb/v1/specs", headers={"Authorization": f"Bearer {secret}"}).status_code == 401


def test_every_role_may_query(client):
    _, c = client
    for secret in (TOKEN, OTHER, ADMIN):
        assert c.get("/kb/v1/specs", headers={"Authorization": f"Bearer {secret}"}).status_code == 200


def test_revocation_after_cache(store, tmp_path):
    sec, c = make(store, tmp_path, rate_per_min=1000, daily_chars=10_000_000)
    with c:
        assert c.get("/kb/v1/specs", headers=AUTH).status_code == 200
        con = sqlite3.connect(tmp_path / "access.sqlite")
        con.execute("UPDATE tokens SET disabled_at = '2026-01-03T00:00:00.000Z' WHERE id = 1")
        con.commit()
        con.close()
        sec.access._cache.clear()  # what the 30 s cache expiry does
        assert c.get("/kb/v1/specs", headers=AUTH).status_code == 401


def test_missing_access_db(store, tmp_path):
    sec = Security(tmp_path, access_path=tmp_path / "nope.sqlite", db_path=tmp_path / "kb.sqlite")
    assert "不存在" in sec.access.check()
    with TestClient(create_app(store, sec), client=("127.0.0.1", 50000)) as c:
        assert c.get("/kb/v1/specs", headers=AUTH).status_code == 401


def test_lockout_after_failures(client):
    _, c = client
    for _ in range(FAILS_BEFORE_LOCK):
        c.get("/kb/v1/specs")
    r = c.get("/kb/v1/specs", headers=AUTH)
    assert r.status_code == 429 and "Retry-After" in r.headers


def test_admin_routes_need_admin(client):
    sec, c = client
    assert c.get("/kb/admin/locks", headers=AUTH).status_code == 403
    for _ in range(FAILS_BEFORE_LOCK):
        c.get("/kb/v1/specs", headers={"X-Forwarded-For": "10.0.0.9"})
    locks = c.get("/kb/admin/locks", headers={"Authorization": f"Bearer {ADMIN}"}).json()
    assert [x["ip"] for x in locks["locked"]] == ["10.0.0.9"]
    assert c.delete("/kb/admin/locks/10.0.0.9", headers={"Authorization": f"Bearer {ADMIN}"}).json() == {"unlocked": True}
    assert c.get("/kb/v1/specs", headers={**AUTH, "X-Forwarded-For": "10.0.0.9"}).status_code == 200


def test_client_ip_from_proxy_header(client):
    sec, c = client
    c.get("/kb/v1/specs", headers={**AUTH, "X-Forwarded-For": "1.2.3.4, 10.0.0.7"})
    assert rows(sec)[-1][3] == "10.0.0.7"  # the proxy appends the real peer; earlier entries are client-supplied


def test_forwarded_for_ignored_from_non_loopback_peer(store, tmp_path):
    sec, c = make(store, tmp_path, peer="10.9.9.9")
    with c:
        c.get("/kb/v1/specs", headers={**AUTH, "X-Forwarded-For": "1.2.3.4"})
    assert rows(sec)[-1][3] == "10.9.9.9"


def test_rest_queries_and_links(client):
    sec, c = client
    r = c.get("/kb/v1/14229/services/0x27", headers=AUTH).json()
    assert r["name"] == "SecurityAccess" and r["viewerUrl"] == "http://viewer.test:5180/#/s/ISO_14229-1-2020/n/10.4"
    assert c.get("/kb/v1/doip/clauses/7.2", headers=AUTH).status_code == 200
    e = c.get("/kb/v1/14229/clauses/99.9", headers=AUTH)
    assert e.status_code == 404 and e.json()["error"]["code"] == "not_found"
    assert c.get("/kb/v1/search", params={"q": "alive check", "spec": "doip"}, headers=AUTH).json()["hits"]
    assert rows(sec)[-1][:2] == ("search", "ok") and rows(sec)[-2][1] == "not_found"


def test_rate_limit_is_per_token(store, tmp_path):
    _, c = make(store, tmp_path, rate_per_min=3, daily_chars=10_000_000)
    with c:
        codes = [c.get("/kb/v1/specs", headers=AUTH).status_code for _ in range(4)]
        other = c.get("/kb/v1/specs", headers={"Authorization": f"Bearer {OTHER}"}).status_code
        own = [c.get("/kb/v1/specs", headers={"Authorization": f"Bearer {SMALL}"}).status_code for _ in range(3)]
    assert codes == [200, 200, 200, 429]
    assert other == 200  # another token, same IP: its own budget
    assert own == [200, 200, 429]  # the token's own rate_per_min (2) wins over the default


def test_daily_quota_is_per_token(store, tmp_path):
    sec, c = make(store, tmp_path, rate_per_min=1000, daily_chars=10_000_000)
    small = {"Authorization": f"Bearer {SMALL}"}
    with c:
        assert c.get("/kb/v1/14229/nrcs/33", headers=small).status_code == 200
        r = c.get("/kb/v1/14229/clauses/10.2.1", headers=small)
        assert r.status_code == 429 and r.json()["error"]["code"] == "quota_exceeded"
        assert c.get("/kb/v1/14229/clauses/10.2.1", headers=AUTH).status_code == 200  # default quota, untouched
    assert [r[4] for r in rows(sec) if r[1] == "quota_exceeded"] == [4]


def mcp(c, method, params, id_=1):
    r = c.post("/mcp", headers=MCP_HEADERS, content=json.dumps({"jsonrpc": "2.0", "id": id_, "method": method, "params": params}))
    assert r.status_code == 200, r.text
    return r.json()


def test_mcp_requires_token(client):
    _, c = client
    r = c.post("/mcp", headers={k: v for k, v in MCP_HEADERS.items() if k != "Authorization"}, content="{}")
    assert r.status_code == 401


def test_mcp_tools(client):
    sec, c = client
    init = mcp(c, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "0"}})
    assert "get_clause" in init["result"]["instructions"]
    tools = {t["name"]: t for t in mcp(c, "tools/list", {})["result"]["tools"]}
    assert set(tools) == {"list_specs", "search", "get_toc", "get_clause", "get_service", "get_nrc", "get_term", "get_table", "get_page_text"}
    assert all(t["annotations"]["readOnlyHint"] for t in tools.values())
    res = mcp(c, "tools/call", {"name": "get_service", "arguments": {"sid": "0x22"}})["result"]
    body = json.loads(res["content"][0]["text"])
    assert body["name"] == "ReadDataByIdentifier" and "structuredContent" not in res
    err = mcp(c, "tools/call", {"name": "get_clause", "arguments": {"spec": "14229", "clause": "99"}})["result"]
    assert err["isError"] and "[not_found]" in err["content"][0]["text"]
    assert [r[:2] + (r[4],) for r in rows(sec)[-2:]] == [("get_service", "ok", 1), ("get_clause", "not_found", 1)]


def test_mcp_resource_and_prompt(client):
    _, c = client
    r = mcp(c, "resources/read", {"uri": "iso://ISO_13400-2-2019/page/12"})["result"]
    assert json.loads(r["contents"][0]["text"])["page"] == 12
    p = mcp(c, "prompts/get", {"name": "answer_with_citations", "arguments": {"question": "What is NRC 0x78?"}})["result"]
    assert "NRC 0x78" in p["messages"][0]["content"]["text"]
