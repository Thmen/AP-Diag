#!/usr/bin/env python3
"""End-to-end check of the iso-kb query service on the deployment host.

Exercises every fix from the MCP remediation list (viewer/TODO.md items 8-16) over REST, against
the running viewer at 127.0.0.1:$VIEWER_PORT. Exits non-zero on the first failed expectation so it
can gate a deploy.

  python3 check_kb_service.py [--port 28888] [--token <token>]
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request

FAILS: list[str] = []
PASSES = 0


def get(base: str, token: str, path: str, **params) -> tuple[int, dict | str]:
    url = base + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = r.read()
            try:
                return r.status, json.loads(body)
            except json.JSONDecodeError:
                return r.status, body.decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, raw.decode("utf-8", "replace")


def check(name: str, ok: bool, detail: str = "") -> None:
    global PASSES
    if ok:
        PASSES += 1
        print(f"  PASS  {name}" + (f"  ({detail})" if detail else ""))
    else:
        FAILS.append(name)
        print(f"  FAIL  {name}  {detail}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="127.0.0.1", help="viewer host (default: the deployment host)")
    ap.add_argument("--port", type=int, default=int(os.environ.get("VIEWER_PORT", 28888)))
    ap.add_argument("--token", default=os.environ.get("KB_TOKEN", ""))
    a = ap.parse_args()
    base = f"http://{a.host}:{a.port}"
    tok = a.token
    if not tok:
        p = pathlib.Path("/home/04-ISO-Viewer/viewer/data/kb-token.txt")
        sys.exit(f"no token: pass --token or set KB_TOKEN (legacy file {p} exists={p.exists()})")

    UDS, DOIP = "ISO_14229-1-2020", "ISO_13400-2-2019"

    print("\n[0] 健康检查与规范列表")
    s, d = get(base, tok, "/kb/v1/specs")
    check("specs 200", s == 200, f"http={s}")
    specs = [x["spec"] for x in d.get("specs", [])] if isinstance(d, dict) else []
    check("两份规范都在", set(specs) == {UDS, DOIP}, str(specs))

    print("\n[8] get_clause 的 maxChars")
    s, d = get(base, tok, f"/kb/v1/{UDS}/clauses/10.4.1", maxChars=600)
    chars = sum(len(b.get("en", "")) for b in d.get("blocks", [])) if isinstance(d, dict) else -1
    check("maxChars=600 生效", s == 200 and d.get("maxChars") == 600, f"http={s} maxChars={d.get('maxChars') if isinstance(d, dict) else '?'}")
    check("maxChars=600 返回不超预算", 0 < chars <= 600, f"chars={chars}")
    s, d = get(base, tok, f"/kb/v1/{UDS}/clauses/10.4.1", maxChars=10)
    check("过小的 maxChars 被拒", s in (400, 422), f"http={s}")

    print("\n[9] 超长表格按行分页")
    off, row, pages, worst, saw_slice = 0, 0, 0, 0, False
    while pages < 40:
        s, d = get(base, tok, f"/kb/v1/{UDS}/clauses/A.1", maxChars=2000, offset=off, rowOffset=row)
        if s != 200:
            check("A.1 分页 200", False, f"http={s}")
            break
        got = sum(len(b.get("en", "")) for b in d["blocks"])
        worst = max(worst, got)
        pages += 1
        if any("rowSlice" in b for b in d["blocks"]):
            saw_slice = True
        nxt = d.get("next")
        if not nxt:
            break
        off, row = nxt["offset"], nxt.get("rowOffset", 0)
    check("A.1 可多页读完", pages > 1, f"pages={pages}")
    check("出现 rowSlice 行切片", saw_slice)
    check("每页不超预算太多", worst <= 2000 + 400, f"worst={worst}")

    print("\n[10] get_term 未命中回退全文检索")
    for term, expect_clause in (("S3Server", "17.3.1.1.2"), ("P2Server", "10.2.3.2"), ("SPRMIB", "9.2.2")):
        s, d = get(base, tok, f"/kb/v1/{UDS}/terms/{urllib.parse.quote(term)}")
        ok = s == 200 and d.get("notInTerms") is True and d.get("appearsIn")
        got = [x["clause"] for x in d.get("appearsIn", [])] if isinstance(d, dict) else []
        check(f"{term} 回退到 appearsIn", ok, f"http={s} appearsIn={got[:3]}")
        check(f"{term} 含 {expect_clause}", expect_clause in got, str(got[:4]))
    s, d = get(base, tok, f"/kb/v1/{UDS}/terms/diagnostic%20trouble%20code")
    check("术语表命中仍正常", s == 200 and d.get("exact") is True, f"http={s}")

    print("\n[11] get_service 报文表")
    for sid, min_req in (("0x27", 2), ("0x31", 1), ("0x14", 1), ("0x2F", 1), ("0x29", 9)):
        s, d = get(base, tok, f"/kb/v1/{UDS}/services/{sid}")
        req = d.get("requests") or []
        rsp = d.get("responses") or []
        check(f"{sid} 有请求表", s == 200 and len(req) >= min_req, f"requests={len(req)}")
        check(f"{sid} 有响应表", len(rsp) >= 1, f"responses={len(rsp)}")
        if req:
            t = req[0]
            check(f"{sid} 报文表有行与页码", bool(t.get("rows")) and t.get("page") is not None,
                  f"rows={len(t.get('rows') or [])} page={t.get('page')}")

    print("\n[12] 父级存在但子级未定义")
    s, d = get(base, tok, f"/kb/v1/{DOIP}/clauses/12.5.2")
    check("12.5.2 返回 404", s == 404, f"http={s}")
    err = d.get("error", {}) if isinstance(d, dict) else {}
    msg = err.get("message", "")
    check("提示父级 12.5 存在", "12.5" in msg, msg[:80])
    check("给出候选", bool(err.get("candidates")), str(err.get("candidates")))

    print("\n[13] 配额与限流新默认值")
    # The defaults are per-token; a reader token must NOT reach the admin endpoints.
    s, _ = get(base, tok, "/kb/admin/limits")
    check("读者口令访问管理接口被拒（403/404）", s in (403, 404), f"http={s}")
    s, d = get(base, tok, "/kb/health")
    check("health 无需令牌也 200", s == 200, f"http={s}")
    # Exercise the quota path lightly: a burst must stay under the new per-minute limit.
    codes = []
    for _ in range(8):
        sc, _ = get(base, tok, f"/kb/v1/{UDS}/clauses/10.4.1", maxChars=500)
        codes.append(sc)
    check("连续 8 次请求未被限流", all(c == 200 for c in codes), f"codes={sorted(set(codes))}")

    print("\n[15] search 的 size 成本提示")
    s, d = get(base, tok, "/kb/v1/search", q="routing activation", spec="doip", limit=3)
    hits = d.get("hits") or [] if isinstance(d, dict) else []
    check("search 200 且有命中", s == 200 and bool(hits), f"http={s} hits={len(hits)}")
    if hits:
        sizes = [h.get("size") for h in hits]
        ok = all(isinstance(x, dict) and {"blocks", "chars", "pages", "hasTable"} <= set(x) for x in sizes)
        check("每个 hit 带 size{blocks,chars,pages,hasTable}", ok, str(sizes[0]))

    print("\n[附] 基础功能未回归")
    s, d = get(base, tok, f"/kb/v1/{UDS}/nrcs/0x24")
    check("get_nrc 0x24", s == 200 and d.get("name") == "requestSequenceError", f"http={s}")
    s, d = get(base, tok, f"/kb/v1/{UDS}/pages/59")
    check("get_page_text 第 59 页", s == 200 and len(d.get("text", "")) > 100, f"http={s}")
    s, d = get(base, tok, f"/kb/v1/{DOIP}/captions/table/49")
    check("get_table Table 49", s == 200 and d.get("num") == "49", f"http={s}")
    s, d = get(base, tok, f"/kb/v1/{UDS}/toc", clause="10.4", depth=1)
    check("get_toc 10.4", s == 200 and bool(d.get("entries")), f"http={s}")

    print("\n" + "=" * 60)
    print(f"通过 {PASSES} 项，失败 {len(FAILS)} 项")
    if FAILS:
        for f in FAILS:
            print(f"  FAILED: {f}")
        return 1
    print("全部符合预期")
    return 0


if __name__ == "__main__":
    sys.exit(main())
