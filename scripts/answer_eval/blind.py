"""Prepare blinded answers for the LLM judge: strip arm identity and MCP-only artefacts.

Reads `answer_eval/.work/answers/{mcp,memory}/<id>.md`, removes the tells that identify the arm
(viewerUrl, block keys, iso:// links, mentions of the query service, quota notices), shuffles the two
answers per question, and writes one judge task per question to `.work/blind/<id>.json` plus a
mapping file `.work/blind/_map.json` so scores can be joined back.

  uv run --project scripts python -m answer_eval blind
  uv run --project scripts python -m answer_eval blind --seed 7
"""

from __future__ import annotations

import argparse
import json
import random
import re

from . import paths

# Tells that would let the judge guess which arm produced an answer.
STRIP_RES = (
    re.compile(r"https?://\S+"),                       # viewer links, PDF links
    re.compile(r"viewerUrl|iso://\S+|blk-\d+"),        # MCP-only artefacts
    re.compile(r"query service|规范查询服务|iso-kb|MCP 服务|get_clause|get_page_text|get_service|get_nrc|get_table|get_term|get_toc|list_specs", re.I),
    re.compile(r"quota_exceeded|配额(?:已)?(?:耗尽|用尽|上限)|额度已满|次日恢复", re.I),
    re.compile(r"（说明：[^）]*）|\(说明：[^)]*\)"),
)


def clean(text: str) -> str:
    for rx in STRIP_RES:
        text = rx.sub(" ", text)
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def run(seed: int = 20261217) -> int:
    questions = {q["id"]: q for q in json.loads(paths.KEY.read_text(encoding="utf-8"))["questions"]}
    arms = {arm: {p.stem: p.read_text(encoding="utf-8") for p in (paths.ANSWERS / arm).glob("*.md")}
            for arm in ("mcp", "memory")}
    common = sorted(set(arms["mcp"]) & set(arms["memory"]))
    if not common:
        print("no questions answered by both arms yet")
        return 1

    out = paths.BLIND
    out.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed)
    mapping, written = {}, 0
    for qid in common:
        key = questions[qid]
        items = [("mcp", clean(arms["mcp"][qid])), ("memory", clean(arms["memory"][qid]))]
        rng.shuffle(items)
        labels = ["answer-01", "answer-02"]
        task = {
            "id": qid,
            "spec": key["spec"],
            "category": key.get("category"),
            "question": key["question"],
            "answers": [{"label": lab, "text": txt} for lab, (_, txt) in zip(labels, items)],
        }
        (out / f"{qid}.json").write_text(json.dumps(task, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        mapping[qid] = {lab: arm for lab, (arm, _) in zip(labels, items)}
        written += 1

    (out / "_map.json").write_text(
        json.dumps({"seed": seed, "mapping": mapping}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {written} blind tasks to {out} (seed {seed})")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seed", type=int, default=20261217, help="shuffle seed (kept in the map for reproducibility)")
    a = ap.parse_args()
    return run(a.seed)


if __name__ == "__main__":
    raise SystemExit(main())
