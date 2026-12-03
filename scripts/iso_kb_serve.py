"""ISO spec query service (REST + MCP) over the viewer datasets. See viewer/KB_SERVICE_DESIGN.md.

  uv run --project scripts --extra kb scripts/iso_kb_serve.py serve            # 127.0.0.1:5181
  uv run --project scripts --extra kb scripts/iso_kb_serve.py token            # where the token is (and the token)
  uv run --project scripts --extra kb scripts/iso_kb_serve.py token --rotate   # new token (restart the service)
  uv run --project scripts --extra kb scripts/iso_kb_serve.py eval             # hit@1 / hit@5 on iso_kb/eval/questions.json

Normally started by the viewer (`pnpm dev` / `pnpm serve`), which proxies /kb and /mcp to it.
Environment: KB_TOKEN, KB_DB, KB_RATE_PER_MIN, KB_DAILY_CHARS, KB_PUBLIC_URL (see iso_kb/security.py, iso_kb/app.py).
"""

from __future__ import annotations

import argparse
import logging
import secrets
import sys
from pathlib import Path

from iso_kb.store import DEFAULT_DATA, REPO

STATE_DIR = REPO / "viewer/data"


def cmd_serve(a: argparse.Namespace) -> None:
    import uvicorn

    from iso_kb.app import create_app
    from iso_kb.security import Security, load_token
    from iso_kb.store import Store

    sys.stdout.reconfigure(line_buffering=True)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    if a.host not in ("127.0.0.1", "localhost", "::1"):
        print(f"[iso-kb] 警告：监听 {a.host}。本服务应只经 viewer 代理访问（默认 127.0.0.1）。", file=sys.stderr)
    token, where, created = load_token(STATE_DIR)
    if created:
        print(f"[iso-kb] 已生成查询服务访问令牌（{where}）：{token}")
    else:
        print(f"[iso-kb] 访问令牌来自 {where}")
    store = Store(a.data)
    sec = Security(STATE_DIR, token)
    print(f"[iso-kb] 审计库 {sec.db_path}；每 IP 每分钟 {sec.rate_per_min} 次、每天 {sec.daily_chars} 字符")
    uvicorn.run(create_app(store, sec), host=a.host, port=a.port, log_level="warning", proxy_headers=False, access_log=False)


def cmd_token(a: argparse.Namespace) -> None:
    from iso_kb.security import load_token

    f = STATE_DIR / "kb-token.txt"
    if a.rotate:
        STATE_DIR.mkdir(parents=True, exist_ok=True)
        f.write_text(secrets.token_urlsafe(24) + "\n", encoding="utf-8")
        print(f"已写入新令牌：{f}（重启查询服务后生效；若设置了 KB_TOKEN 则以环境变量为准）")
    token, where, _ = load_token(STATE_DIR)
    print(f"{where}: {token}")


def cmd_eval(a: argparse.Namespace) -> None:
    from iso_kb.evaluate import main

    sys.exit(main(a.data, a.verbose))


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("serve", help="run the service")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=5181)
    s.add_argument("--data", type=Path, default=DEFAULT_DATA, help="viewer dataset directory")
    s.set_defaults(fn=cmd_serve)
    t = sub.add_parser("token", help="show (or --rotate) the shared access token")
    t.add_argument("--rotate", action="store_true")
    t.set_defaults(fn=cmd_token)
    e = sub.add_parser("eval", help="search hit rate on the question set")
    e.add_argument("--data", type=Path, default=DEFAULT_DATA)
    e.add_argument("-v", "--verbose", action="store_true")
    e.set_defaults(fn=cmd_eval)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
