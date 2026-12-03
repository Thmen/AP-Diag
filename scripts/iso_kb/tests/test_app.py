"""HTTP behaviour: token, lockout, rate limit, quota, audit, and the MCP endpoint."""

import json
import sqlite3

import pytest
from starlette.testclient import TestClient

from iso_kb.app import create_app
from iso_kb.security import FAILS_BEFORE_LOCK, Security

TOKEN = "test-token-123456"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
MCP_HEADERS = {**AUTH, "Accept": "application/json, text/event-stream", "Content-Type": "application/json",
               "MCP-Protocol-Version": "2025-06-18"}


def make(store, tmp_path, **kw):
    sec = Security(tmp_path, TOKEN, db_path=tmp_path / "kb.sqlite", **kw)
    # Peer on loopback, as when the viewer's Vite proxy forwards the request.
    return sec, TestClient(create_app(store, sec, public_url="http://viewer.test:5180"), client=("127.0.0.1", 50000))


@pytest.fixture
def client(store, tmp_path):
    sec, c = make(store, tmp_path, rate_per_min=1000, daily_chars=10_000_000)
    with c:
        yield sec, c


def rows(sec):
    return sqlite3.connect(sec.db_path).execute("SELECT tool, status, chars, source_ip FROM requests ORDER BY id").fetchall()


def test_health_is_open(client):
    _, c = client
    r = c.get("/kb/health")
    assert r.status_code == 200 and r.json()["service"] == "iso-kb"


def test_token_required(client):
    sec, c = client
    assert c.get("/kb/v1/specs").status_code == 401
    assert c.get("/kb/v1/specs", headers={"Authorization": "Bearer wrong"}).status_code == 401
    r = c.get("/kb/v1/specs", headers=AUTH)
    assert r.status_code == 200 and r.json()["specs"]
    assert [x[1] for x in rows(sec)] == ["unauthorized", "unauthorized", "ok"]


def test_lockout_after_failures(client):
    _, c = client
    for _ in range(FAILS_BEFORE_LOCK):
        c.get("/kb/v1/specs")
    r = c.get("/kb/v1/specs", headers=AUTH)
    assert r.status_code == 429 and "Retry-After" in r.headers


def test_client_ip_from_proxy_header(client):
    sec, c = client
    c.get("/kb/v1/specs", headers={**AUTH, "X-Forwarded-For": "1.2.3.4, 10.0.0.7"})
    assert rows(sec)[-1][3] == "10.0.0.7"  # the proxy appends the real peer; earlier entries are client-supplied


def test_forwarded_for_ignored_from_non_loopback_peer(store, tmp_path):
    sec = Security(tmp_path, TOKEN, db_path=tmp_path / "kb.sqlite")
    with TestClient(create_app(store, sec), client=("10.9.9.9", 50000)) as c:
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


def test_rate_limit(store, tmp_path):
    _, c = make(store, tmp_path, rate_per_min=3, daily_chars=10_000_000)
    with c:
        codes = [c.get("/kb/v1/specs", headers=AUTH).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_daily_quota(store, tmp_path):
    sec, c = make(store, tmp_path, rate_per_min=1000, daily_chars=3000)
    with c:
        assert c.get("/kb/v1/14229/nrcs/33", headers=AUTH).status_code == 200
        r = c.get("/kb/v1/14229/clauses/10.2.1", headers=AUTH)
    assert r.status_code == 429 and r.json()["error"]["code"] == "quota_exceeded"
    assert rows(sec)[-1][1] == "quota_exceeded"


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
    assert [r[:2] for r in rows(sec)[-2:]] == [("get_service", "ok"), ("get_clause", "not_found")]


def test_mcp_resource_and_prompt(client):
    _, c = client
    r = mcp(c, "resources/read", {"uri": "iso://ISO_13400-2-2019/page/12"})["result"]
    assert json.loads(r["contents"][0]["text"])["page"] == 12
    p = mcp(c, "prompts/get", {"name": "answer_with_citations", "arguments": {"question": "What is NRC 0x78?"}})["result"]
    assert "NRC 0x78" in p["messages"][0]["content"]["text"]
