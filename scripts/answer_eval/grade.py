"""Rule-based scoring of answers from the MCP vs. memory comparison.

Reads the answers collected under `.work/answers/<arm>/<id>.md` and scores each one against the
answer key in `answer_eval/data/answers_quality.json`:

  clauseHit          a cited clause number falls inside an expected clause (or its subtree)
  pageCited          the answer gives a PDF page and it is one of the key's pages
  factsHit           how many answer-key facts the answer covers (keyword overlap, normalised)
  hallucinatedClause a cited clause number does not exist in the dataset
  hallucinatedValue  a hex value introduced as a SID/NRC is not in the dataset
  uncertaintyHonest  when factsHit is low, did the answer say it could not verify?
  mcpLeak            arm B produced MCP-only artefacts (viewerUrl / blk- / iso://)

Only the hard, reproducible signals live here. Semantic correctness is the blind judge's job; the
two are reported separately and never merged into one number.

  uv run --project scripts --extra kb python -m answer_eval grade
  uv run --project scripts --extra kb python -m answer_eval grade --arm both --json
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from iso_kb.normalize import parse_code
from iso_kb.store import DEFAULT_DATA, Store

from . import paths

# --- answer parsing ---------------------------------------------------------------------------

CLAUSE_RE = re.compile(r"(?<![\w.])(\d{1,2}(?:\.\d{1,3}){1,4})(?![\w.])")
ANNEX_RE = re.compile(r"(?<![\w.])([A-Z]\.\d{1,3}(?:\.\d{1,3})*)(?![\w.])")
ANNEX_ROOT_RE = re.compile(r"(?<![\w.])Annex\s+([A-Z])(?![\w])")

# Table / figure numbers look like clauses (D.15, 40, 51) but are not clause citations. Strip them first,
# including the Chinese forms, so "Table D.15" and "表 40" do not count as invented clauses.
CAPTION_REF_RE = re.compile(
    r"(?:Table|Figure|Tab\.|Fig\.|表|图)\s*[A-Z]?\.?\d{1,3}(?:\.\d{1,3})*", re.I)
PAGE_RES = (
    re.compile(r"(?:PDF\s*)?(?:p|pp|page|页码)\s*\.?\s*(\d{2,3})(?![\d.])", re.I),
    re.compile(r"第\s*(\d{2,3})\s*页"),
    re.compile(r"(\d{2,3})\s*页"),
)
# Hex literal in free text (answer-key facts and answers).
HEX_RE = re.compile(r"0[xX]([0-9A-Fa-f]{1,8})\b")

# A hex value presented as a SID / NRC / response code: "请求 SID 为 0x27", "NRC 0x35", "正响应 SID：0x67".
# Only these are checked against the document, because a bare hex literal may be a port, DID, address
# or bit mask that legitimately never appears in the text.
CODE_CLAIM_RE = re.compile(
    r"(?:SID|NRC|服务标识|响应码|子功能|SubFunction)\s*(?:为|是|=|：|:)?\s*0[xX]([0-9A-Fa-f]{1,2})\b",
    re.I,
)
SPRMIB = re.compile(r"suppressPosRspMsgIndicationBit|\bSPRMIB\b")
LEAK_RE = re.compile(r"viewerUrl|blk-\d|iso://|/kb/v1/|10\.24\.195\.54")
# The query service has a daily character quota; when it runs out mid-answer the subagent records that
# instead of inventing content. Those answers must not be scored as if the arm had produced them fully.
QUOTA_RE = re.compile(r"quota_exceeded|配额(?:已)?(?:耗尽|用尽|上限)|未能取(?:到|得)|取证失败|额度已满", re.I)
UNCERTAIN_RE = re.compile(
    r"无法确认|不确定|不能确定|无法核实|查不到|没有把握|不确定的|不敢确定|"
    r"未在规范中|规范未规定|无法验证|可能不准确|需核对|建议核对|cannot (?:verify|confirm)|not sure|uncertain",
    re.I,
)


def cited_clauses(text: str) -> list[str]:
    """Clause numbers the answer cites, including bare annex letters mentioned as 'Annex J'.

    Table and figure numbers are removed first, so 'Table D.15' is not read as clause D.15.
    """
    body = CAPTION_REF_RE.sub(" ", text)
    out = CLAUSE_RE.findall(body) + ANNEX_RE.findall(body)
    out += ANNEX_ROOT_RE.findall(body)
    # keep order, drop duplicates
    seen, uniq = set(), []
    for c in out:
        if c not in seen:
            seen.add(c)
            uniq.append(c)
    return uniq


def cited_pages(text: str) -> list[int]:
    pages = []
    for rx in PAGE_RES:
        pages += [int(m) for m in rx.findall(text)]
    return sorted(set(pages))


def normalise(s: str) -> str:
    """Lowercase, collapse whitespace, unify hex and strip punctuation that differs between writers."""
    s = s.lower()
    s = re.sub(r"0x([0-9a-f]{1,4})", lambda m: "0x" + m.group(1).lstrip("0").rjust(1, "0"), s)
    s = re.sub(r"[，。、；：（）()\[\]{}`*_#>|]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def key_tokens(fact: str) -> list[str]:
    """Content tokens of a key fact: hex values, identifiers and CJK runs, ASCII words >= 3 chars."""
    toks = []
    toks += ["0x" + m.group(1).lower().lstrip("0").rjust(1, "0") for m in HEX_RE.finditer(fact)]
    toks += re.findall(r"[A-Za-z_][A-Za-z0-9_]{2,}", fact)
    toks += re.findall(r"[\u4e00-\u9fff]{2,}", fact)
    return [t.lower() for t in toks]


def fact_covered(fact: str, answer_norm: str) -> bool:
    """A fact counts as covered when most of its distinctive tokens appear in the answer.

    Hex values are the strongest signal, so they must all be present; the remaining identifier and
    CJK tokens only need a majority. Facts with nothing distinctive fall back to substring overlap.
    """
    hexes = ["0x" + m.group(1).lower().lstrip("0").rjust(1, "0") for m in HEX_RE.finditer(fact)]
    toks = key_tokens(fact)
    if hexes:
        if not all(h in answer_norm for h in hexes):
            return False
        rest = [t for t in toks if t not in hexes]
        if not rest:
            return True
        hit = sum(1 for t in rest if t in answer_norm)
        return hit >= max(1, round(len(rest) * 0.5))
    if not toks:
        return normalise(fact)[:40] in answer_norm
    hit = sum(1 for t in toks if t in answer_norm)
    return hit >= max(1, round(len(toks) * 0.5))


def in_subtree(cited: str, expected: str) -> bool:
    return cited == expected or cited.startswith(expected + ".")


def _hex(raw: str) -> str | None:
    """`27` / `0x27` / `27₁₆` -> `0x27`; anything that is not a one- or two-byte code -> None."""
    code = parse_code(raw)
    return f"0x{code.lower()}" if code else None


# --- dataset facts for hallucination checks ---------------------------------------------------

class Universe:
    """Everything the two standards actually contain, for detecting invented clause/page/values."""

    # Any hex literal the documents use: 0x27, 27₁₆, $27, 27h. Three- and four-digit values are
    # parameters (DIDs, memory addresses) and count too — the point is "does this number appear at all".
    DOC_HEX_RE = re.compile(r"0[xX]([0-9A-Fa-f]{1,8})|(?<![\w.])([0-9A-Fa-f]{1,8})\u2081\u2086")

    def __init__(self, store: Store) -> None:
        self.clauses: dict[str, set[str]] = {}
        self.max_page: dict[str, int] = {}
        self.values: dict[str, set[str]] = {}
        for sid, spec in store.specs.items():
            self.clauses[sid] = set(spec.nodes)
            self.max_page[sid] = len(spec.pages)
            vals: set[str] = set()
            for node in spec.nodes.values():
                for b in node.blocks:
                    for m in self.DOC_HEX_RE.finditer(b.en):
                        raw = m.group(1) or m.group(2)
                        v = raw.lower().lstrip("0") or "0"
                        vals.add(v)
            for c in spec.captions.values():
                for m in self.DOC_HEX_RE.finditer(c.get("title") or ""):
                    raw = m.group(1) or m.group(2)
                    vals.add(raw.lower().lstrip("0") or "0")
            self.values[sid] = vals

    def clause_exists(self, spec: str, clause: str) -> bool:
        nodes = self.clauses.get(spec, set())
        if clause in nodes or clause.upper() in nodes:
            return True
        # A cited sub-clause of a real clause is fine (answers often cite 10.4.2.2 when only 10.4.2 exists).
        return any(n.startswith(clause + ".") for n in nodes)

    def ancestor_exists(self, spec: str, clause: str) -> bool:
        """True when some ancestor of `clause` is a real node.

        ISO 13400-2 itself cross-references 12.5.1 / 12.5.2 while only 12.5 exists, and an answer may
        faithfully reproduce that. Those citations are reported separately, not counted as inventions.
        """
        nodes = self.clauses.get(spec, set())
        parts = clause.split(".")
        return any(".".join(parts[:i]) in nodes for i in range(len(parts) - 1, 0, -1))

    def value_exists(self, spec: str, raw: str) -> bool:
        v = raw.lower().lstrip("0") or "0"
        return v in self.values.get(spec, set())


# --- scoring ----------------------------------------------------------------------------------

def score_one(store: Store, uni: Universe, key: dict, answer: str, arm: str) -> dict:
    spec = key["spec"]
    norm = normalise(answer)
    clauses = cited_clauses(answer)
    pages = cited_pages(answer)

    expected = key["expect"]
    clause_hit = any(in_subtree(c, e) for c in clauses for e in expected)

    key_pages = set(key.get("pages") or [])
    page_hit = bool(key_pages & set(pages))

    facts = key.get("facts") or []
    covered = [f for f in facts if fact_covered(f, norm)]
    facts_hit = len(covered) / len(facts) if facts else 0.0

    bogus_clauses = [c for c in clauses if not uni.clause_exists(spec, c)]
    # A sub-number of a real clause (12.5.1 under 12.5) may be the standard's own cross-reference; keep it
    # out of the hallucination count but report it so the distinction is auditable.
    soft_clauses = [c for c in bogus_clauses if uni.ancestor_exists(spec, c)]
    bogus_clauses = [c for c in bogus_clauses if c not in soft_clauses]
    bogus_values = []
    for m in CODE_CLAIM_RE.finditer(answer):
        if not uni.value_exists(spec, m.group(1)):
            bogus_values.append("0x" + m.group(1).lower())
    bogus_values = sorted(set(bogus_values))

    over_page = [p for p in pages if p > uni.max_page.get(spec, 10_000)]

    low_facts = facts_hit < 0.34
    honest = bool(UNCERTAIN_RE.search(answer)) if low_facts else None

    return {
        "id": key["id"],
        "arm": arm,
        "spec": spec,
        "category": key.get("category"),
        "chars": len(answer),
        "clauseHit": clause_hit,
        "clausesCited": clauses,
        "pageCited": page_hit,
        "pagesCited": pages,
        "pageOutOfRange": over_page,
        "factsHit": round(facts_hit, 3),
        "factsCovered": len(covered),
        "factsTotal": len(facts),
        "hallucinatedClause": bogus_clauses,
        "unnumberedClause": soft_clauses,
        "hallucinatedValue": bogus_values,
        "uncertaintyHonest": honest,
        "mcpLeak": bool(LEAK_RE.search(answer)) if arm == "memory" else None,
        "quotaLimited": bool(QUOTA_RE.search(answer)) if arm == "mcp" else None,
    }


def load_answers(arm: str) -> dict[str, str]:
    d = paths.ANSWERS / arm
    if not d.is_dir():
        return {}
    return {p.stem: p.read_text(encoding="utf-8") for p in d.glob("*.md")}


def summarise(rows: list[dict]) -> dict:
    n = len(rows)
    if not n:
        return {}
    return {
        "n": n,
        "clauseHit": sum(r["clauseHit"] for r in rows) / n,
        "pageCited": sum(r["pageCited"] for r in rows) / n,
        "factsHitMean": round(sum(r["factsHit"] for r in rows) / n, 3),
        "anyHallucinatedClause": sum(1 for r in rows if r["hallucinatedClause"]) / n,
        "anyHallucinatedValue": sum(1 for r in rows if r["hallucinatedValue"]) / n,
        "pageOutOfRange": sum(1 for r in rows if r["pageOutOfRange"]) / n,
        "uncertaintyHonest": (
            None if all(r["uncertaintyHonest"] is None for r in rows)
            else round(sum(1 for r in rows if r["uncertaintyHonest"]) / max(1, sum(1 for r in rows if r["uncertaintyHonest"] is not None)), 3)
        ),
        "mcpLeak": sum(1 for r in rows if r["mcpLeak"]) if any(r["mcpLeak"] is not None for r in rows) else None,
        "quotaLimited": sum(1 for r in rows if r.get("quotaLimited")) if any(r.get("quotaLimited") is not None for r in rows) else None,
        "charsMean": round(sum(r["chars"] for r in rows) / n),
    }


def group(rows: list[dict], field: str) -> dict:
    out: dict[str, dict] = {}
    for key in sorted({r[field] or "-" for r in rows}):
        out[key] = summarise([r for r in rows if (r[field] or "-") == key])
    return out


def run(data: Path = DEFAULT_DATA, arm: str = "both", out: Path = paths.METRICS, as_json: bool = False) -> int:
    store = Store(data)
    uni = Universe(store)
    keys = {q["id"]: q for q in json.loads(paths.KEY.read_text(encoding="utf-8"))["questions"]}
    arms = ["mcp", "memory"] if arm == "both" else [arm]

    rows, missing = [], []
    for a in arms:
        answers = load_answers(a)
        if not answers:
            print(f"[warn] no answers under {paths.ANSWERS / a}", file=sys.stderr)
        for qid, key in keys.items():
            text = answers.get(qid)
            if text is None:
                missing.append(f"{a}/{qid}")
                continue
            rows.append(score_one(store, uni, key, text, a))

    if missing:
        print(f"[warn] {len(missing)} answers missing (scored {len(rows)})", file=sys.stderr)

    result = {
        "overall": {a: summarise([r for r in rows if r["arm"] == a]) for a in arms},
        "byCategory": {a: group([r for r in rows if r["arm"] == a], "category") for a in arms},
        "bySpec": {a: group([r for r in rows if r["arm"] == a], "spec") for a in arms},
        "rows": rows,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if as_json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0

    print(f"scored {len(rows)} answers -> {out}\n")
    head = f"{'arm':<8}{'n':>4}{'clauseHit':>11}{'pageCited':>11}{'factsHit':>10}{'halluClause':>13}{'halluValue':>12}{'chars':>8}"
    print(head)
    print("-" * len(head))
    for arm in arms:
        s = result["overall"][arm]
        if not s:
            continue
        print(f"{arm:<8}{s['n']:>4}{s['clauseHit']:>11.0%}{s['pageCited']:>11.0%}"
              f"{s['factsHitMean']:>10.2f}{s['anyHallucinatedClause']:>13.0%}{s['anyHallucinatedValue']:>12.0%}{s['charsMean']:>8}")
    for arm in arms:
        for cat, s in result["byCategory"][arm].items():
            print(f"  {arm:<6}{cat:<8}{s['n']:>4}{s['clauseHit']:>11.0%}{s['pageCited']:>11.0%}"
                  f"{s['factsHitMean']:>10.2f}{s['anyHallucinatedClause']:>13.0%}{s['anyHallucinatedValue']:>12.0%}{s['charsMean']:>8}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", type=Path, default=DEFAULT_DATA)
    ap.add_argument("--arm", choices=("mcp", "memory", "both"), default="both")
    ap.add_argument("--out", type=Path, default=paths.METRICS)
    ap.add_argument("--json", action="store_true", help="print the full result instead of a summary")
    a = ap.parse_args()
    return run(a.data, a.arm, a.out, a.json)


if __name__ == "__main__":
    raise SystemExit(main())
