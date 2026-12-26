"""Which question ids still need an answer file, per arm.

  uv run --project scripts python -m answer_eval pending --arm memory
  uv run --project scripts python -m answer_eval pending --arm mcp --limit 8
"""

from __future__ import annotations

import argparse
import json

from . import paths


def run(arm: str, limit: int = 0, spec: str | None = None) -> int:
    questions = json.loads(paths.KEY.read_text(encoding="utf-8"))["questions"]
    done = {p.stem for p in (paths.ANSWERS / arm).glob("*.md")}
    todo = [q for q in questions if q["id"] not in done and (not spec or q["spec"] == spec)]
    if limit:
        todo = todo[:limit]
    print(f"{arm}: {len(done)} done, {len(todo)} pending (showing {len(todo)})")
    for q in todo:
        print(f"{q['id']}\t{q['spec']}\t{q['category']}\t{q['question']}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--arm", choices=("mcp", "memory"), required=True)
    ap.add_argument("--limit", type=int, default=0, help="print at most N ids")
    ap.add_argument("--spec", help="only this spec")
    a = ap.parse_args()
    return run(a.arm, a.limit, a.spec)


if __name__ == "__main__":
    raise SystemExit(main())
