"""Join blind-judge scores back onto the arms and summarise.

Reads the judge output written by hand into `.work/blind_scores.json` (a flat list of
{id, label, correctness, completeness, citations, calibration, note}) plus `.work/blind/_map.json`,
so every score can be attributed to an arm without the judge ever seeing the arm.

  uv run --project scripts python -m answer_eval join
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

from . import paths

DIMS = ("correctness", "completeness", "citations", "calibration")


def run(scores_path: Path = paths.SCORES) -> int:
    mapping = json.loads((paths.BLIND / "_map.json").read_text(encoding="utf-8"))["mapping"]
    scores = json.loads(scores_path.read_text(encoding="utf-8"))

    rows, skipped = [], []
    for s in scores:
        qid, label = s.get("id"), s.get("label")
        arm = mapping.get(qid, {}).get(label)
        if arm is None:
            skipped.append(f"{qid}/{label}")
            continue
        rows.append({**s, "arm": arm})

    by_arm: dict[str, dict] = {}
    for arm in ("mcp", "memory"):
        arm_rows = [r for r in rows if r["arm"] == arm]
        if not arm_rows:
            continue
        by_arm[arm] = {
            "n": len(arm_rows),
            **{f"{d}Mean": round(sum(r[d] for r in arm_rows) / len(arm_rows), 2) for d in DIMS},
            **{f"{d}Wins": 0 for d in DIMS},
        }

    # head-to-head per question
    per_q: dict[str, dict] = defaultdict(dict)
    for r in rows:
        per_q[r["id"]][r["arm"]] = r
    h2h = []
    for qid, arms in sorted(per_q.items()):
        if "mcp" not in arms or "memory" not in arms:
            continue
        m, mem = arms["mcp"], arms["memory"]
        h2h.append({
            "id": qid,
            "mcpTotal": sum(m[d] for d in DIMS),
            "memoryTotal": sum(mem[d] for d in DIMS),
            **{f"mcp_{d}": m[d] for d in DIMS},
            **{f"memory_{d}": mem[d] for d in DIMS},
        })
        for d in DIMS:
            if m[d] > mem[d]:
                by_arm["mcp"][f"{d}Wins"] += 1
            elif mem[d] > m[d]:
                by_arm["memory"][f"{d}Wins"] += 1

    out = {
        "comparedQuestions": len(h2h),
        "byArm": by_arm,
        "headToHead": h2h,
        "skipped": skipped,
    }
    paths.JUDGE_SUMMARY.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"joined {len(rows)} scores over {len(h2h)} questions -> {paths.JUDGE_SUMMARY}")
    if skipped:
        print(f"skipped {len(skipped)}: {skipped}")
    head = f"{'arm':<8}{'n':>4}" + "".join(f"{d:>14}" for d in DIMS)
    print("\n" + head)
    print("-" * len(head))
    for arm, s in by_arm.items():
        print(f"{arm:<8}{s['n']:>4}" + "".join(f"{s[f'{d}Mean']:>14.2f}" for d in DIMS))
    print("\nhead-to-head wins (per dimension):")
    for arm, s in by_arm.items():
        print(f"  {arm:<7}" + "  ".join(f"{d}={s[f'{d}Wins']}" for d in DIMS))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scores", type=Path, default=paths.SCORES)
    a = ap.parse_args()
    return run(a.scores)


if __name__ == "__main__":
    raise SystemExit(main())
