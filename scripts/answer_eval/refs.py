"""Dump reference text for each question so the answer key can be authored from the standard.

For every question in the retrieval set (`iso_kb/eval/questions.json`) this writes the body text of
each expected clause — recursing into children for container nodes and paginating long ones — into
`answer_eval/.work/refs/<id>.md`, so the facts / pages / commonErrors fields of the answer-quality
set are grounded in the spec, not in memory.

  uv run --project scripts --extra kb python -m answer_eval dump-refs
  uv run --project scripts --extra kb python -m answer_eval dump-refs --only uds-seed-key doip-ra-codes
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from iso_kb.store import DEFAULT_DATA, Store

from . import paths

QUESTIONS = paths.SCRIPTS / "iso_kb/eval/questions.json"

MAX_BLOCKS = 40  # per clause page; enough for the definition and its tables
MAX_DEPTH = 3  # container nodes recurse this deep (10.4 -> 10.4.2 -> 10.4.2.2)
MAX_PAGES = 6  # get_clause pages per node before giving up


def clause_text(store: Store, spec: str, clause: str, depth: int = 0) -> tuple[str, list[str]]:
    """Body text of one clause; container nodes recurse into their children, long nodes paginate."""
    try:
        d = store.clause(spec, clause)
    except Exception as exc:  # noqa: BLE001 - a missing clause is data, not a crash
        return f"(clause {clause} not resolvable: {exc})", []
    lines = [f"{'#' * (3 + depth)} {d['clause']['num']} {d['clause']['title']}  (p.{d['clause']['page']})"]
    pages = 0
    while True:
        for b in d["blocks"][:MAX_BLOCKS]:
            lines.append(f"[{b['key']} p.{b['page']}] {b.get('en', '')}")
        pages += 1
        nxt = d.get("next")
        if not nxt or pages >= MAX_PAGES:
            if nxt:
                lines.append(f"(… more blocks, next offset {nxt['offset']})")
            break
        d = store.clause(spec, clause, offset=nxt["offset"])
    resolved = [d["clause"]["id"]] if d["totalBlocks"] else []
    if not d["totalBlocks"]:
        for child in d.get("children", []):
            if depth >= MAX_DEPTH:
                lines.append(f"(… children not expanded: {child['clause']})")
                continue
            text, got = clause_text(store, spec, child["clause"], depth + 1)
            lines.append(text)
            resolved += got
    return "\n".join(lines), resolved


def run(data: Path = DEFAULT_DATA, only: set[str] | None = None) -> int:
    store = Store(data)
    questions = json.loads(QUESTIONS.read_text(encoding="utf-8"))["questions"]
    if only:
        questions = [q for q in questions if q["id"] in only]

    out = paths.REFS
    out.mkdir(parents=True, exist_ok=True)
    index = []
    for q in questions:
        spec = q.get("spec") or q.get("expectSpec")
        parts = [f"# {q['id']}", f"spec: {spec}", f"q: {q['q']}", f"expect: {q['expect']}", ""]
        resolved = []
        for clause in q["expect"]:
            text, got = clause_text(store, spec, clause)
            parts.append(text)
            parts.append("")
            resolved += got
        (out / f"{q['id']}.md").write_text("\n".join(parts), encoding="utf-8")
        index.append({"id": q["id"], "spec": spec, "expect": q["expect"], "resolved": resolved})

    (out / "_index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    missing = [i["id"] for i in index if not i["resolved"]]
    print(f"dumped {len(index)} questions to {out}")
    if missing:
        print(f"unresolved expectations: {missing}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", type=Path, default=DEFAULT_DATA)
    ap.add_argument("--only", nargs="*", help="question ids to dump (default: all)")
    a = ap.parse_args()
    return run(a.data, set(a.only) if a.only else None)


if __name__ == "__main__":
    raise SystemExit(main())
