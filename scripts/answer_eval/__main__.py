"""Command line for the answer-quality evaluation and the query-service smoke tests.

  uv run --project scripts --extra kb python -m answer_eval dump-refs
  uv run --project scripts python -m answer_eval write-prompts
  uv run --project scripts --extra kb python -m answer_eval grade
  uv run --project scripts python -m answer_eval show --arm mcp --verbose
  uv run --project scripts python -m answer_eval blind
  uv run --project scripts python -m answer_eval join
  uv run --project scripts python -m answer_eval pending --arm memory

  # smoke tests against a live deployment
  python -m answer_eval check-service --token <token> --port 28888
  uv run --project scripts --extra kb python -m answer_eval check-mcp --url <url> --token <token>

Sub-commands take their own flags; run `python -m answer_eval <cmd> --help` for details.
"""

from __future__ import annotations

import argparse
import sys

from . import blind, check_mcp, check_service, grade, join, pending, refs, show, write_prompts


def main() -> int:
    ap = argparse.ArgumentParser(
        prog="answer_eval",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("dump-refs", help="export expected-clause text for each question")
    sub.add_parser("write-prompts", help="write per-question prompts for both arms")
    sub.add_parser("grade", help="rule-based scoring of collected answers")
    sub.add_parser("show", help="print per-question metrics")
    sub.add_parser("blind", help="strip arm identity and build judge tasks")
    sub.add_parser("join", help="join blind scores back onto the arms")
    sub.add_parser("pending", help="list questions still missing an answer")
    sub.add_parser("check-service", help="REST smoke test of a live query service")
    sub.add_parser("check-mcp", help="MCP smoke test of a live query service")

    # `--help` and bare invocation are handled by argparse above; only a real sub-command reaches here.
    a, rest = ap.parse_known_args()
    mod = {
        "dump-refs": refs, "write-prompts": write_prompts, "grade": grade,
        "show": show, "blind": blind, "join": join, "pending": pending,
        "check-service": check_service, "check-mcp": check_mcp,
    }[a.cmd]

    # Delegate to the sub-module's own parser so each command keeps its flags in one place.
    sys.argv = [f"answer_eval {a.cmd}", *rest]
    return mod.main()


if __name__ == "__main__":
    raise SystemExit(main())
