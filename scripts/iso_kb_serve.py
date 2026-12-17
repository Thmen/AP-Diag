"""ISO spec query service (REST + MCP) over the viewer datasets. See viewer/KB_SERVICE_DESIGN.md.

  uv run --project scripts --extra kb scripts/iso_kb_serve.py serve            # 127.0.0.1:5181
  uv run --project scripts --extra kb scripts/iso_kb_serve.py eval             # hit@1 / hit@5 on iso_kb/eval/questions.json

Normally started by the viewer (`pnpm dev` / `pnpm serve`), which proxies /kb and /mcp to it.
Access tokens are issued in the viewer's admin panel (#/admin) and read from viewer/data/access.sqlite.
Environment: VIEWER_ACCESS_DB, KB_DB, KB_RATE_PER_MIN, KB_DAILY_CHARS, KB_PUBLIC_URL (see iso_kb/security.py, iso_kb/app.py).
"""

from __future__ import annotations

import argparse
import logging
import os
import sys
from pathlib import Path

from iso_kb.store import DEFAULT_DATA, REPO

STATE_DIR = Path(os.environ["VIEWER_DATA_DIR"]).resolve() if os.environ.get("VIEWER_DATA_DIR") else REPO / "viewer/data"


def cmd_serve(a: argparse.Namespace) -> None:
    import uvicorn

    from iso_kb.app import create_app
    from iso_kb.security import Security
    from iso_kb.store import Store

    sys.stdout.reconfigure(line_buffering=True)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    if a.host not in ("127.0.0.1", "localhost", "::1"):
        print(f"[iso-kb] 警告：监听 {a.host}。本服务应只经 viewer 代理访问（默认 127.0.0.1）。", file=sys.stderr)
    if os.environ.get("KB_TOKEN"):
        print("[iso-kb] 环境变量 KB_TOKEN 已不再生效：口令改由阅读器管理面板签发", file=sys.stderr)
    store = Store(a.data)
    sec = Security(STATE_DIR)
    problem = sec.access.check()
    print(f"[iso-kb] 口令库 {sec.access.path}" + (f"（{problem}）" if problem else ""))
    print(f"[iso-kb] 审计库 {sec.db_path}；默认每个口令每分钟 {sec.rate_per_min} 次、每天 {sec.daily_chars} 字符")
    uvicorn.run(create_app(store, sec), host=a.host, port=a.port, log_level="warning", proxy_headers=False, access_log=False)


def cmd_token(_a: argparse.Namespace) -> None:
    print("查询服务不再有单独的共享令牌：在阅读器管理面板（#/admin）签发口令，读者及以上角色都能访问查询服务。")
    print("找回管理员口令：在部署目录执行 ./start.sh admin-token")
    sys.exit(1)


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
    t = sub.add_parser("token", help="(retired) tokens are issued in the viewer's admin panel")
    t.set_defaults(fn=cmd_token)
    e = sub.add_parser("eval", help="search hit rate on the question set")
    e.add_argument("--data", type=Path, default=DEFAULT_DATA)
    e.add_argument("-v", "--verbose", action="store_true")
    e.set_defaults(fn=cmd_eval)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
