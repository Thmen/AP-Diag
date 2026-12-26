"""Print per-question rows from the metrics file for inspection.

  uv run --project scripts python -m answer_eval show
  uv run --project scripts python -m answer_eval show --arm memory --verbose
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import paths


def run(metrics: Path = paths.METRICS, arm: str | None = None, verbose: bool = False) -> int:
    data = json.loads(metrics.read_text(encoding="utf-8"))
    rows = [r for r in data["rows"] if not arm or r["arm"] == arm]
    for r in rows:
        print(f"{r['arm']:<7}{r['id']:<20} clause={str(r['clauseHit']):<5} page={str(r['pageCited']):<5} "
              f"facts={r['factsHit']:.2f} ({r['factsCovered']}/{r['factsTotal']})  "
              f"halluC={r['hallucinatedClause'] or '-'}  halluV={r['hallucinatedValue'] or '-'}")
        if verbose:
            print(f"        cited={r['clausesCited']}")
            print(f"        pages={r['pagesCited']} outOfRange={r['pageOutOfRange'] or '-'} "
                  f"honest={r['uncertaintyHonest']} leak={r['mcpLeak']} quota={r.get('quotaLimited')}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--metrics", type=Path, default=paths.METRICS)
    ap.add_argument("--arm", choices=("mcp", "memory"), help="only this arm")
    ap.add_argument("--verbose", action="store_true", help="also print cited clauses and pages")
    a = ap.parse_args()
    return run(a.metrics, a.arm, a.verbose)


if __name__ == "__main__":
    raise SystemExit(main())
