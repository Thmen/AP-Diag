"""Query normalisation. Mirrors viewer/src/search.ts (normalizeToken, tokenize, jumps) so that the reader's
Ctrl+K box and the query service understand the same inputs; tests/test_normalize.py pins the shared cases."""

from __future__ import annotations

import re
from dataclasses import dataclass

SUB16 = "\u2081\u2086"
HEX_SUB_RE = re.compile(r"([0-9A-F]{2,8})\u2081\u2086")
CJK_RE = re.compile(r"[\u3400-\u9fff]")
CJK_RUN_RE = re.compile(r"[\u3400-\u9fff]+")
SPLIT_RE = re.compile(r"[\s,;:()\[\]{}<>\"'“”‘’=/\\|，。；：、（）《》—]+")
EDGE_RE = re.compile(r"^[.\-–—]+|[.\-–—]+$")
HEX_TOKEN_RE = re.compile(r"(?:0x|\$)?([0-9a-f]{2,8})(?:h|\u2081\u2086)?", re.I)
CAMEL_RE = re.compile(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+")


def normalize_token(t: str) -> str:
    """`0x27`, `27h`, `$27`, `27₁₆` -> `0x27`; everything else lower-cased."""
    m = HEX_TOKEN_RE.fullmatch(t)
    if m and (re.match(r"0x|\$", t, re.I) or re.search(r"(h|\u2081\u2086)$", t, re.I)):
        return "0x" + m.group(1).lower()
    return t.lower()


def is_cjk(t: str) -> bool:
    return bool(CJK_RE.search(t))


def _bigrams(run: str) -> list[str]:
    return [run] if len(run) < 2 else [run[i : i + 2] for i in range(len(run) - 1)]


def tokenize(s: str) -> list[str]:
    """Raw tokens (case kept). Chinese has no word boundaries, so CJK runs become overlapping bigrams."""
    s = HEX_SUB_RE.sub(r" 0x\1 ", s)
    s = CJK_RUN_RE.sub(lambda m: " " + " ".join(_bigrams(m.group(0))) + " ", s)
    out = []
    for t in SPLIT_RE.split(s):
        t = EDGE_RE.sub("", t)
        if t:
            out.append(t)
    return out


def index_terms(s: str) -> str:
    """Text as stored in the full-text index: normalised tokens, plus camelCase parts so that
    `security access` also finds `SecurityAccess`."""
    out: list[str] = []
    for t in tokenize(s):
        n = normalize_token(t)
        out.append(n)
        if not n.startswith("0x") and not is_cjk(t):
            parts = CAMEL_RE.findall(t)
            if len(parts) > 1:
                out.extend(p.lower() for p in parts)
    return " ".join(out)


def query_terms(q: str) -> list[str]:
    seen: list[str] = []
    for t in tokenize(q):
        n = normalize_token(t)
        if n not in seen:
            seen.append(n)
    return seen


def hex_display(s: str, mode: str) -> str:
    """`27₁₆` -> `0x27` when mode is "0x"; the source notation is kept for "sub16"."""
    return HEX_SUB_RE.sub(r"0x\1", s) if mode == "0x" else s


# --------------------------------------------------------------------------- jump intents


@dataclass(frozen=True)
class Jump:
    kind: str  # hex | clause | caption | page
    value: str
    qualifier: str | None = None  # hex: "sid" | "nrc" | None; caption: "table" | "figure"


_HEX_Q = re.compile(r"(?:(sid|nrc)\s*)?(?:0x|\$)?([0-9a-f]{2})(?:h|\u2081\u2086)?", re.I)
_CLAUSE_Q = re.compile(r"(?:§|clause\s*|章节?\s*)?((?:\d{1,2}|[A-J])(?:\.\d{1,2}){0,5})", re.I)
_CAPTION_Q = re.compile(r"(table|tab|t|表|figure|fig|f|图)\s*((?:[A-J]\.)?\d+)", re.I)
_PAGE_Q = re.compile(r"(?:p|page|第)\s*(\d{1,3})\s*页?", re.I)


def parse_jumps(raw: str) -> list[Jump]:
    """Structured intents in a query, in the order search.ts tries them. Resolution against a spec is the store's job."""
    q = raw.strip()
    out: list[Jump] = []
    if m := _HEX_Q.fullmatch(q):
        out.append(Jump("hex", m.group(2).upper(), m.group(1).lower() if m.group(1) else None))
    if m := _CLAUSE_Q.fullmatch(q):
        out.append(Jump("clause", m.group(1)))
    if m := _CAPTION_Q.fullmatch(q):
        kind = "table" if re.fullmatch(r"table|tab|t|表", m.group(1), re.I) else "figure"
        out.append(Jump("caption", m.group(2).upper(), kind))
    if m := _PAGE_Q.fullmatch(q):
        out.append(Jump("page", m.group(1)))
    return out


def parse_code(raw: str) -> str | None:
    """A one-byte code (SID / NRC / sub-function): `27`, `0x27`, `27h`, `$27`, `27₁₆` -> `27`."""
    m = re.fullmatch(r"\s*(?:0x|\$)?([0-9a-f]{1,2})(?:h|\u2081\u2086)?\s*", raw, re.I)
    return m.group(1).upper().zfill(2) if m else None
