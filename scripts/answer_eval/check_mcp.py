"""Exercise the same fixes through the MCP endpoint, using the official SDK client.

Confirms the tool names, parameter names and result shapes an agent actually sees, rather than the
REST shapes. Run on the deployment host (or anywhere that can reach the viewer).

  python3 check_kb_mcp.py --url http://127.0.0.1:28888/mcp --token <token>
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys

import httpx2
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

FAILS: list[str] = []
PASSES = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global PASSES
    if ok:
        PASSES += 1
        print(f"  PASS  {name}" + (f"  ({detail})" if detail else ""))
    else:
        FAILS.append(name)
        print(f"  FAIL  {name}  {detail}")


def payload(res) -> dict:
    return json.loads(res.content[0].text) if res.content else {}


async def run(url: str, token: str) -> int:
    """Async body so `__main__` (which is sync) can drive it with asyncio.run."""
    headers = {"Authorization": f"Bearer {token}"}
    UDS, DOIP = "ISO_14229-1-2020", "ISO_13400-2-2019"

    async with httpx2.AsyncClient(headers=headers) as http:
        async with streamable_http_client(url, http_client=http) as (r, w):
            async with ClientSession(r, w) as s:
                init = await s.initialize()
                print(f"\n[0] 握手 {init.server_info.name} v{init.server_info.version}")
                check("initialize 成功", bool(init.server_info.name))

                tools = await s.list_tools()
                names = {t.name for t in tools.tools}
                check("9 个工具齐全",
                      names == {"list_specs", "search", "get_toc", "get_clause", "get_service",
                                "get_nrc", "get_term", "get_table", "get_page_text"},
                      str(sorted(names)))

                print("\n[8] get_clause 的 max_chars 参数")
                gc = next(t for t in tools.tools if t.name == "get_clause")
                props = gc.input_schema.get("properties", {})
                check("schema 含 max_chars", "max_chars" in props, str(sorted(props)))
                check("schema 含 row_offset", "row_offset" in props, str(sorted(props)))
                res = await s.call_tool("get_clause", {"spec": "14229", "clause": "10.4.1", "max_chars": 600})
                p = payload(res)
                got = sum(len(b.get("en", "")) for b in p.get("blocks", []))
                check("max_chars=600 生效", p.get("maxChars") == 600 and 0 < got <= 600,
                      f"maxChars={p.get('maxChars')} chars={got}")

                print("\n[9] 行分页 row_offset")
                res = await s.call_tool("get_clause",
                                        {"spec": "14229", "clause": "A.1", "max_chars": 2000,
                                         "offset": 5, "row_offset": 20})
                p = payload(res)
                slices = [b.get("rowSlice") for b in p.get("blocks", []) if "rowSlice" in b]
                check("返回 rowSlice", bool(slices), str(slices[:1]))
                check("从 row 20 开始", bool(slices) and slices[0]["from"] == 20, str(slices[:1]))
                check("next 带 rowOffset", (p.get("next") or {}).get("rowOffset") is not None,
                      str(p.get("next")))

                print("\n[10] get_term 回退")
                res = await s.call_tool("get_term", {"term": "S3Server", "spec": "14229"})
                p = payload(res)
                got = [x["clause"] for x in p.get("appearsIn", [])]
                check("notInTerms + appearsIn", p.get("notInTerms") is True and "17.3.1.1.2" in got, str(got))

                print("\n[11] get_service 报文表")
                res = await s.call_tool("get_service", {"sid": "0x27"})
                p = payload(res)
                check("requests 非空", len(p.get("requests") or []) >= 2,
                      f"requests={len(p.get('requests') or [])}")
                check("responses 非空", len(p.get("responses") or []) >= 1,
                      f"responses={len(p.get('responses') or [])}")

                print("\n[12] 子级未定义提示")
                res = await s.call_tool("get_clause", {"spec": "13400", "clause": "12.5.2"})
                text = res.content[0].text if res.content else ""
                check("isError", res.is_error, f"isError={res.is_error}")
                check("提到父级 12.5", "12.5" in text, text[:80])

                print("\n[15] search 的 size")
                res = await s.call_tool("search", {"q": "routing activation", "spec": "doip", "limit": 3})
                p = payload(res)
                sizes = [h.get("size") for h in p.get("hits", [])]
                check("hits 带 size", bool(sizes) and all(isinstance(x, dict) for x in sizes), str(sizes[:1]))

                print("\n[附] 其它工具未回归")
                for tool, args, key in (
                    ("get_nrc", {"code": "0x24"}, "requestSequenceError"),
                    ("get_toc", {"spec": "14229", "clause": "10.4", "depth": 1}, None),
                    ("get_table", {"spec": "doip", "kind": "table", "num": "49"}, None),
                    ("get_page_text", {"spec": "14229", "page": 59}, None),
                    ("list_specs", {}, None),
                ):
                    res = await s.call_tool(tool, args)
                    ok = not res.is_error
                    if tool == "get_nrc":
                        ok = ok and payload(res).get("name") == key
                    check(f"{tool} 正常", ok)

    print("\n" + "=" * 60)
    print(f"通过 {PASSES} 项，失败 {len(FAILS)} 项")
    if FAILS:
        for f in FAILS:
            print(f"  FAILED: {f}")
        return 1
    print("MCP 路径全部符合预期")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--url", default="http://127.0.0.1:28888/mcp")
    ap.add_argument("--token", required=True)
    a = ap.parse_args()
    return asyncio.run(run(a.url, a.token))


if __name__ == "__main__":
    sys.exit(main())
