"""Search hit rate on eval/questions.json: hit@1 / hit@5 over the ranked clauses (structured jumps first, then
full-text hits). A result counts when it is an expected clause or lies in its subtree."""

from __future__ import annotations

import json
from pathlib import Path

from .store import Store

QUESTIONS = Path(__file__).with_name("eval") / "questions.json"


def _within(clause: str | None, expect: list[str]) -> bool:
    return bool(clause) and any(clause == e or clause.startswith(e + ".") for e in expect)


def run(store: Store, questions: list[dict]) -> list[dict]:
    out = []
    for q in questions:
        r = store.search(q["q"], spec=q.get("spec"), limit=5)
        want_spec = q.get("spec") or q.get("expectSpec")
        ranked = [(j["spec"], j.get("clause")) for j in r["jumps"] if j.get("clause")]
        ranked += [(h["spec"], h["clause"]) for h in r["hits"]]
        ranks = [i for i, (s, c) in enumerate(ranked[:5]) if (not want_spec or s == want_spec) and _within(c, q["expect"])]
        out.append({"id": q["id"], "q": q["q"], "rank": ranks[0] + 1 if ranks else None,
                    "top": [c for _, c in ranked[:5]], "expect": q["expect"]})
    return out


def main(data_dir: Path, verbose: bool = False) -> int:
    questions = json.loads(QUESTIONS.read_text(encoding="utf-8"))["questions"]
    results = run(Store(data_dir), questions)
    n = len(results)
    hit1 = sum(1 for r in results if r["rank"] == 1)
    hit5 = sum(1 for r in results if r["rank"])
    for r in results:
        if verbose or not r["rank"]:
            mark = f"#{r['rank']}" if r["rank"] else "MISS"
            print(f"{mark:>5}  {r['id']:<22} {r['q']!r:<50} expect {r['expect']} got {r['top']}")
    print(f"questions {n}  hit@1 {hit1}/{n} ({hit1 / n:.0%})  hit@5 {hit5}/{n} ({hit5 / n:.0%})")
    return 0
