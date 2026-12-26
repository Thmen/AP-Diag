"""Write per-question prompt files for both arms under `answer_eval/.work/prompts/`.

Both arms get identical wording; the only difference is whether the query service may be used.

  uv run --project scripts python -m answer_eval write-prompts
  uv run --project scripts python -m answer_eval write-prompts --only uds-seed-key doip-ports
"""

from __future__ import annotations

import argparse
import json
import sys

from . import paths
from .prompts import build


def run(only: set[str] | None = None, arm: str = "both") -> int:
    questions = json.loads(paths.KEY.read_text(encoding="utf-8"))["questions"]
    if only:
        questions = [q for q in questions if q["id"] in only]
        if not questions:
            print("no matching ids", file=sys.stderr)
            return 1

    out = paths.PROMPTS
    out.mkdir(parents=True, exist_ok=True)
    arms = ["mcp", "memory"] if arm == "both" else [arm]
    for a in arms:
        for q in questions:
            (out / f"{a}__{q['id']}.txt").write_text(build(a, q["spec"], q["question"]), encoding="utf-8")
    print(f"wrote {len(questions) * len(arms)} prompt files to {out}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="*", help="question ids (default: all)")
    ap.add_argument("--arm", choices=("mcp", "memory", "both"), default="both")
    a = ap.parse_args()
    return run(set(a.only) if a.only else None, a.arm)


if __name__ == "__main__":
    raise SystemExit(main())
