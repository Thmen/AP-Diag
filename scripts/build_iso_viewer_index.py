"""Build the ISO 14229-1 viewer dataset (viewer/public/data/<stem>/, layout in iso_viewer_dataset.py).

Writes the English fields, then merges the Chinese translation memory (build_iso_viewer_i18n.build).

Sources:
  - PDF outline + per-page text layer (authoritative structure / page numbers)
  - MinerU Markdown (readable body: tables, figures)

The PDF outline is used as the table of contents because MinerU drops many
headings in this document. Markdown chunks are aligned to outline entries by
normalized title matching; unaligned entries fall back to PDF page text in the
viewer.

Usage:
  uv run --project scripts scripts/build_iso_viewer_index.py
"""

from __future__ import annotations

import argparse
import html
import re
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from pypdf import PdfReader

import build_iso_viewer_i18n
from iso_viewer_dataset import DEFAULT_DIR, FORMAT, REPO, Dataset, encode_blocks

DEFAULT_PDF = REPO / "autosar/dm/iso/ISO 14229-1-2020.pdf"
DEFAULT_MD = REPO / "autosar/dm/markdown/ISO_14229-1-2020/ISO_14229-1-2020.md"

SUB16 = "\u2081\u2086"  # ₁₆

CLAUSE_RE = re.compile(r"^((?:\d{1,2}|[A-J])(?:\.\d{1,2})*)\s+(.+)$")
ANNEX_RE = re.compile(r"^Annex\s+([A-J])\s+\((normative|informative)\)\s*(.*)$")
CAPTION_RE = re.compile(r"^(Table|Figure)\s+((?:[A-J]\.)?\d+)\s+[—–-]\s*(.+)$")
SERVICE_RE = re.compile(r"^(\w+)\s+\(([0-9A-F]{2})16\)\s+service$")

LATEX_SYMBOLS = {
    r"\geq": "≥", r"\ge": "≥", r"\leq": "≤", r"\le": "≤", r"\neq": "≠",
    r"\times": "×", r"\pm": "±", r"\cdot": "·", r"\ldots": "…", r"\dots": "…",
    r"\rightarrow": "→", r"\to": "→", r"\leftarrow": "←", r"\infty": "∞",
    r"\mu": "µ", r"\%": "%", r"\colon": ":", r"\#": "#", r"\&": "&",
}


# --------------------------------------------------------------------------- text cleanup


def norm(s: str) -> str:
    s = s.replace("\\_", "_")
    s = re.sub(r"\\[a-zA-Z]+", "", s)
    return re.sub(r"[^a-z0-9]", "", s.lower())


def hex_title(s: str) -> str:
    return re.sub(r"\(([0-9A-F]{2,8})16\)", lambda m: f"({m.group(1)}{SUB16})", s)


def _delatex_segment(seg: str) -> str:
    s = seg
    for k, v in sorted(LATEX_SYMBOLS.items(), key=lambda kv: -len(kv[0])):
        s = s.replace(k, v)
    s = s.replace("\\ ", " ").replace("\\,", "").replace("\\;", "")
    s = re.sub(r"\\[a-zA-Z]+", "", s)
    s = s.replace("{", "").replace("}", "")
    compact = re.sub(r"\s+", "", s)
    m = re.fullmatch(r"\(?([0-9A-FS]{2,8}?)[iLl]?_?(?:16|i6)\)?(:?)", compact) or re.fullmatch(
        r"\(?([0-9A-FS]{2})\)?(:?)", compact
    )
    if m:
        digits = m.group(1).replace("S", "5")
        if re.fullmatch(r"[0-9A-F]+", digits) and len(digits) % 2 == 0:
            body = f"{digits}{SUB16}"
            if compact.startswith("("):
                body = f"({body})"
            return body + m.group(2)
    m = re.fullmatch(r"\(?([0-9A-F]{2,8}?)_?16(?:to|t0|t\^|\^|–|-|t)([0-9A-F]{2,8}?)_?16\)?", compact)
    if m:
        return f"{m.group(1)}{SUB16} to {m.group(2)}{SUB16}"
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"(?<=\b\w) (?=\w\b)", "", s)
    s = re.sub(r"\b([0-9A-F]{2,8})\s*_\s*(?:16|i6)(?![0-9])", lambda m: f"{m.group(1)}{SUB16}", s)
    s = re.sub(SUB16 + r"\s*t[o0]\s*~?\s*", f"{SUB16} to ", s)
    s = re.sub(r"\s*\^\s*([A-Za-z0-9]+)", r"<sup>\1</sup>", s)
    s = re.sub(r"\s*_\s*([A-Za-z0-9]+)", r"<sub>\1</sub>", s)
    return s.strip()


def delatex(text: str) -> str:
    return re.sub(r"(?<!\\)\$([^$\n]{1,200}?)(?<!\\)\$", lambda m: _delatex_segment(m.group(1)), text)


HEX_PLAIN_RE = re.compile(r"(?<![\w.:/\-])(?<!ISO )(?<!IEC )(?<!ISO°)((?:[0-9A-F]{2}){1,4})16(?![\w])")


def hexify(text: str) -> str:
    text = HEX_PLAIN_RE.sub(lambda m: f"{m.group(1)}{SUB16}", text)
    return re.sub(r"\b([0-9A-F]{2})16(?=[0-9A-F]{2}" + SUB16 + ")", lambda m: f"{m.group(1)}{SUB16} ", text)


WORD_RE = re.compile(r"[A-Za-z][A-Za-z0-9_]*")
SENTENCE_STARTERS = {
    "This", "The", "These", "If", "In", "It", "For", "When", "Each", "A", "An", "No", "Only", "Any", "All",
    "Note", "NOTE", "EXAMPLE", "See", "Refer", "Date", "Signature", "Certificate", "Delivered", "Setting",
}


def build_glue_map(pages: list[str]) -> dict[str, str]:
    """MinerU drops the space at PDF line breaks ("required tosupport"); rebuild those joins from the PDF text layer."""
    vocab: set[str] = set()
    pairs: dict[str, str] = {}
    for page in pages:
        lines = [ln.strip() for ln in page.splitlines() if ln.strip()]
        for ln in lines:
            vocab.update(WORD_RE.findall(ln))
        for a_ln, b_ln in zip(lines, lines[1:]):
            a = WORD_RE.findall(a_ln)
            b = WORD_RE.findall(b_ln)
            if not a or not b or not a_ln.endswith(a[-1]) or not b_ln.startswith(b[0]):
                continue
            left, right = a[-1], b[0]
            if right[0].islower():
                pairs[left + right] = f"{left} {right}"
            elif right in SENTENCE_STARTERS:
                pairs[left + right] = f"{left}<br>{right}"
    return {k: v for k, v in pairs.items() if k not in vocab}


def fix_glue(text: str, glue: dict[str, str]) -> str:
    parts = re.split(r"(<[^>]+>|!\[[^\]]*\]\([^)]*\))", text)
    for i in range(0, len(parts), 2):
        parts[i] = WORD_RE.sub(lambda m: glue.get(m.group(0), m.group(0)), parts[i])
    return "".join(parts)


def strip_header_footer(page_text: str) -> str:
    out = []
    for ln in page_text.splitlines():
        t = ln.strip()
        if not t:
            continue
        if t.startswith("ISO 14229-1:2020(E)") or "All rights reserved" in t:
            continue
        if re.fullmatch(r"\d{1,3}", t):
            continue
        out.append(ln.rstrip())
    return "\n".join(out)


# --------------------------------------------------------------------------- outline


@dataclass
class Node:
    id: str
    num: str
    title: str
    page: int
    kind: str  # front | clause | annex | back
    parent: str | None = None
    level: int = 0
    md: str = ""
    md_line: int = -1
    children: list[str] = field(default_factory=list)


def read_outline(reader: PdfReader):
    rows: list[tuple[str, int]] = []

    def walk(items):
        for it in items:
            if isinstance(it, list):
                walk(it)
            else:
                rows.append((re.sub(r"\s+", " ", it.title).strip(), reader.get_destination_page_number(it) + 1))

    walk(reader.outline)
    return rows


def build_nodes(rows):
    nodes: dict[str, Node] = {}
    order: list[str] = []
    captions: dict[str, dict] = {}
    for title, page in rows:
        if title == "Blank Page":
            continue
        cm = CAPTION_RE.match(title)
        if cm:
            key = f"{cm.group(1).lower()}:{cm.group(2)}"
            captions.setdefault(key, {
                "id": key, "kind": cm.group(1).lower(), "num": cm.group(2),
                "title": hex_title(cm.group(3)), "page": page,
            })
            continue
        am = ANNEX_RE.match(title)
        if am:
            nid = am.group(1)
            if nid not in nodes:
                nodes[nid] = Node(nid, f"Annex {nid}", f"({am.group(2)}) {am.group(3)}".strip(), page, "annex")
                order.append(nid)
            continue
        m = CLAUSE_RE.match(title)
        if m:
            nid = m.group(1)
            if nid not in nodes:
                nodes[nid] = Node(nid, nid, hex_title(m.group(2)), page, "clause")
                order.append(nid)
            continue
        nid = "front:" + norm(title) if title in ("Foreword", "Introduction") else "back:" + norm(title)
        if nid not in nodes:
            nodes[nid] = Node(nid, "", title, page, "front" if nid.startswith("front:") else "back")
            order.append(nid)

    for nid in order:
        n = nodes[nid]
        if n.kind not in ("clause",):
            continue
        p = nid
        while "." in p:
            p = p.rsplit(".", 1)[0]
            if p in nodes:
                n.parent = p
                break
    for nid in order:
        n = nodes[nid]
        lvl, p = 0, n.parent
        while p:
            lvl += 1
            p = nodes[p].parent
        n.level = lvl
        if n.parent:
            nodes[n.parent].children.append(nid)
    return nodes, order, captions


# --------------------------------------------------------------------------- markdown alignment


def align_markdown(nodes: dict[str, Node], order: list[str], md_lines: list[str]):
    start = next(i for i, ln in enumerate(md_lines) if ln.strip() == "## Foreword")
    normed = [norm(ln.lstrip("#").strip()) for ln in md_lines]
    pos = start
    for nid in order:
        n = nodes[nid]
        if n.kind == "annex":
            target = norm(f"Annex {nid}")
            pred = lambda s, t=target: s.startswith(t)
        else:
            full = norm(f"{n.num} {re.sub(SUB16, '16', n.title)}")
            t = full[: max(len(norm(n.num)) + 12, min(len(full), 28))]
            pred = lambda s, t=t: s.startswith(t)
        hit = next((i for i in range(pos, len(md_lines)) if normed[i] and pred(normed[i])), None)
        if hit is None and n.kind == "clause":
            head = norm(n.num) + norm(n.title)[:6]
            hit = next(
                (i for i in range(pos, min(len(md_lines), pos + 600))
                 if md_lines[i].lstrip("#").strip().startswith(n.num + " ") and normed[i].startswith(head)),
                None,
            )
        if hit is not None:
            n.md_line = hit
            pos = hit + 1

    aligned = [nid for nid in order if nodes[nid].md_line >= 0]
    for a, b in zip(aligned, aligned[1:] + [None]):
        s = nodes[a].md_line + 1
        e = nodes[b].md_line if b else len(md_lines)
        nodes[a].md = "\n".join(md_lines[s:e]).strip("\n")
    return aligned


# --------------------------------------------------------------------------- body transforms


def transform_body(md: str, nodes: dict[str, Node], captions: dict[str, dict], glue: dict[str, str]) -> str:
    out = []
    for ln in md.split("\n"):
        raw = ln
        if raw.lstrip().startswith("#"):
            raw = raw.lstrip("#").strip()
            if raw.lower().startswith("annex ") or not raw:
                pass
            elif not CAPTION_RE.match(raw):
                raw = f"**{raw}**"
        raw = delatex(raw)
        raw = fix_glue(raw, glue)
        raw = hexify(raw)
        cm = CAPTION_RE.match(raw.strip("* "))
        if cm:
            key = f"{cm.group(1).lower()}:{cm.group(2)}"
            anchor = anchor_id(key)
            raw = f'<p class="caption" id="{anchor}">{html.escape(raw.strip("* "), quote=False)}</p>'
        else:
            raw = link_xrefs(raw, nodes, captions)
        out.append(raw)
    return "\n".join(out)


def _block_norm(block: str) -> str:
    text = re.sub(r"<[^>]+>|!\[[^\]]*\]\([^)]*\)", " ", block).replace(SUB16, "16")
    return norm(html.unescape(text))


def add_page_markers(md: str, first: int, last: int, page_norm: list[str]) -> tuple[str, int]:
    """Prefix blocks with <div class="pg" data-page="N"> whenever the PDF page changes (located via page text)."""
    blocks = re.split(r"\n\s*\n", md)
    cur, located, out = first, 0, []
    for b in blocks:
        n = _block_norm(b)
        page = None
        if len(n) >= 16:
            for sig in (n[:32], n[len(n) // 2 : len(n) // 2 + 32]):
                page = next((p for p in range(cur, min(last, len(page_norm)) + 1) if sig in page_norm[p - 1]), None)
                if page:
                    break
        if page:
            located += 1
            if page != cur or not out:
                out.append(f'<div class="pg" data-page="{page}"></div>')
            cur = page
        out.append(b)
    return "\n\n".join(out), located


def extract_terms(nodes: dict[str, Node]) -> list[dict]:
    terms: list[dict] = []
    if "3" in nodes:
        lines = [ln.strip() for ln in nodes["3"].md.splitlines()]
        i = 0
        while i < len(lines):
            m = re.fullmatch(r"(?:#+\s*)?(3\.\d+)", lines[i])
            if not m:
                i += 1
                continue
            ref, j, names = m.group(1), i + 1, []
            while j < len(lines) and not lines[j]:
                j += 1
            if j < len(lines):
                names.append(lines[j].lstrip("#").strip())
                j += 1
            while j < len(lines):
                if not lines[j]:
                    j += 1
                elif lines[j].startswith("#") and len(lines[j]) < 50 and not re.fullmatch(r"#+\s*3\.\d+", lines[j]):
                    names.append(lines[j].lstrip("#").strip())
                    j += 1
                else:
                    break
            definition = []
            while j < len(lines) and not re.fullmatch(r"(?:#+\s*)?3\.\d+", lines[j]) and not lines[j].startswith("## 4 "):
                if lines[j]:
                    definition.append(lines[j])
                j += 1
            if names:
                text = hexify(delatex(" ".join(definition)))
                text = re.sub(r"\s*\((3\.\d+)\)", "", text)
                terms.append({"term": names[0], "alias": names[1:], "def": text[:600], "ref": ref, "kind": "term"})
            i = j
    if "4" in nodes:
        for ln in nodes["4"].md.splitlines():
            m = re.match(r"^([A-Z][A-Za-z0-9_\\.\-/]*[A-Za-z0-9])\s+(.+?)\s*$", ln.replace("\\_", "_"))
            if m and m.group(1).upper() == m.group(1) and len(m.group(1)) >= 2:
                terms.append({"term": m.group(1), "alias": [], "def": m.group(2), "ref": "4", "kind": "abbr"})
    return terms


SUBFUNC_LINE_RE = re.compile(
    r"^([0-9A-F]{2})16(?:\s*(?:to|–|-)\s*([0-9A-F]{2})16)?\s+([A-Za-z][A-Za-z0-9_]*)\s+.*?\b(M|U|C\d?)\s+"
    r"(?:[a-z][\w-]*\s+|-\s+)?([A-Z][A-Z0-9_]*)$"
)


def _clean_cell(c: str) -> str:
    c = re.sub(r"\s+", " ", html.unescape(c)).strip()
    return c


def _caption_tables(md: str) -> list[tuple[str, list[list[str]]]]:
    """(caption, rows) pairs for HTML / pipe tables directly preceded by a 'Table N — …' line."""
    out = []
    lines = md.split("\n")
    for i, ln in enumerate(lines):
        is_pipe = ln.startswith("|")
        if "<table>" not in ln and not is_pipe:
            continue
        if is_pipe and i > 0 and lines[i - 1].startswith("|"):
            continue
        cap = next((lines[k].strip() for k in range(i - 1, max(-1, i - 3), -1) if lines[k].strip()), "")
        if is_pipe:
            end = i
            while end < len(lines) and lines[end].startswith("|"):
                end += 1
            block = "\n".join(lines[i:end])
        else:
            block = ln
        tables = parse_tables(block)
        if tables and CAPTION_RE.match(cap):
            out.append((cap, [[_clean_cell(c) for c in r] for r in tables[0]]))
    return out


def extract_service_cards(
    nodes: dict[str, Node], order: list[str], services: list[dict], pages: list[str], glue: dict[str, str]
) -> None:
    clean = lambda md: hexify(fix_glue(delatex(md), glue))
    session_tbl = {}
    for nid in order:
        md = clean(nodes[nid].md)
        for cap, rows in _caption_tables(md):
            if "Services allowed during default and non-default diagnostic session" in cap:
                notes: dict[str, str] = {}
                for r in rows[1:]:
                    if len(r) == 1:
                        for k, v in re.findall(r"(?:^|(?<=\.))\s*([a-e])\s*(?=[A-Z])(.*?)(?=(?<=\.)\s*[a-e]\s*[A-Z]|$)", r[0]):
                            notes[k] = v.strip()

                def cell(v: str) -> dict:
                    v = re.sub(r"<[^>]+>", "", v).strip()
                    if v.upper() == "X":
                        return {"state": "yes"}
                    m = re.fullmatch(r"[xX]\s*([a-eA-E])", v)
                    if m:
                        return {"state": "cond", "note": notes.get(m.group(1).lower(), "")}
                    return {"state": "no"}

                for r in rows[1:]:
                    m = re.search(r"([0-9A-F]{2})" + SUB16, r[0]) if r else None
                    if m and len(r) >= 3:
                        session_tbl[m.group(1)] = {"default": cell(r[1]), "nonDefault": cell(r[2])}
        if session_tbl:
            break

    def subtree(nid: str) -> list[str]:
        out, stack = [], [nid]
        while stack:
            x = stack.pop(0)
            out.append(x)
            stack = nodes[x].children + stack
        return out

    for s in services:
        ids = subtree(s["node"])
        s["rsid"] = f"{int(s['sid'], 16) + 0x40:02X}"
        s["sessions"] = session_tbl.get(s["sid"])
        subs: list[dict] = []
        sf_node = next((i for i in ids if re.search(r"Request message SubFunction", nodes[i].title)), None)
        if sf_node:
            idx = order.index(sf_node)
            after = next((x for x in order[idx + 1 :] if not x.startswith(sf_node + ".")), None)
            last = nodes[after].page if after else nodes[sf_node].page
            lines = [ln.strip() for p in range(nodes[sf_node].page, last + 2) if p <= len(pages) for ln in pages[p - 1].splitlines()]
            seen, started, pending = set(), False, ""
            for ln in lines:
                if re.match(r"^Table [\w.]+\s+[—–-]\s+Request message SubFunction", ln):
                    started = True
                    continue
                if not started:
                    continue
                if re.match(r"^Table [\w.]+\s+[—–-]\s+", ln):
                    break
                m = SUBFUNC_LINE_RE.match(ln)
                if m and m.group(1) not in seen:
                    seen.add(m.group(1))
                    subs.append({
                        "code": m.group(1), "end": m.group(2), "name": m.group(3),
                        "cvt": m.group(4), "mnemonic": m.group(5), "codes": None,
                    })
                elif re.fullmatch(r"(?:[0-9A-F]{2}16\s*(?:,|to|–|-)?\s*)+", ln):
                    pending = f"{pending} {ln}".strip()
                    if not ln.endswith(","):
                        first = pending[:2]
                        if first not in seen:
                            seen.add(first)
                            subs.append({"code": first, "end": None, "name": "", "cvt": "", "mnemonic": "",
                                         "codes": hexify(pending.rstrip(","))})
                        pending = ""
            subs.sort(key=lambda x: int(x["code"], 16))
        s["subfunctions"] = subs
        s["subfunctionNode"] = sf_node

        def messages(kind: str) -> list[dict]:
            out = []
            for i in ids:
                if not re.search(rf"{kind} message definition", nodes[i].title, re.I):
                    continue
                for cap, rows in _caption_tables(clean(nodes[i].md)):
                    if not re.search(rf"{kind} message definition", cap, re.I):
                        continue
                    cm = CAPTION_RE.match(cap)
                    body = [r for r in rows[1:] if len(r) >= 4]
                    notes = [r[0] for r in rows[1:] if len(r) == 1 and r[0]]
                    out.append({
                        "caption": cap, "table": f"table:{cm.group(2)}", "node": i,
                        "rows": body, "notes": notes,
                    })
            return out

        s["requests"] = messages("Request")
        s["responses"] = messages("Positive response")


def anchor_id(key: str) -> str:
    kind, num = key.split(":", 1)
    return f"{'tbl' if kind == 'table' else 'fig'}-{num.replace('.', '-')}"


XREF_CAP_RE = re.compile(r"\b(Table|Figure)\s+((?:[A-J]\.)?\d+)\b")
XREF_ANNEX_RE = re.compile(r"\bAnnex\s+([A-J])\b")
XREF_CLAUSE_RE = re.compile(
    r"\b(see|See|in|to|and|of|or|Clause|clause|subclause|per|under|with|by|from)\s+"
    r"((?:\d{1,2}|[A-J])(?:\.\d{1,2}){1,5})\b(?!\.\d)"
)


def link_xrefs(line: str, nodes: dict[str, Node], captions: dict[str, dict]) -> str:
    if not line.strip() or line.lstrip().startswith("!["):
        return line

    def cap(m):
        key = f"{m.group(1).lower()}:{m.group(2)}"
        if key in captions:
            return f'<a class="xref" data-ref="{key}">{m.group(0)}</a>'
        return m.group(0)

    def annex(m):
        return f'<a class="xref" data-ref="node:{m.group(1)}">{m.group(0)}</a>' if m.group(1) in nodes else m.group(0)

    def clause(m):
        num = m.group(2)
        if num in nodes:
            return f'{m.group(1)} <a class="xref" data-ref="node:{num}">{num}</a>'
        return m.group(0)

    line = XREF_CAP_RE.sub(cap, line)
    line = XREF_ANNEX_RE.sub(annex, line)
    line = XREF_CLAUSE_RE.sub(clause, line)
    return line


# --------------------------------------------------------------------------- structured extraction


class _TableParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows: list[list[str]] = []
        self._cell: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.rows.append([])
        elif tag == "td":
            self._cell = []

    def handle_endtag(self, tag):
        if tag == "td" and self._cell is not None:
            self.rows[-1].append("".join(self._cell).strip())
            self._cell = None

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)


def parse_tables(md: str) -> list[list[list[str]]]:
    tables = []
    for m in re.finditer(r"<table>.*?</table>", md, flags=re.S):
        p = _TableParser()
        p.feed(m.group(0))
        tables.append(p.rows)
    for m in re.finditer(r"(?:^\|.*\|[ \t]*\n?)+", md, flags=re.M):
        rows = [
            [c.strip() for c in ln.strip().strip("|").split("|")]
            for ln in m.group(0).strip().splitlines()
            if not re.fullmatch(r"\|[\s:\-|]+\|", ln.strip())
        ]
        tables.append(rows)
    return tables


HEXCODE_RE = re.compile(r"([0-9A-F]{2})" + SUB16)
NRC_NAME_OVERRIDES = {"5D": "DeAuthentication failed"}


def extract_nrcs(nodes: dict[str, Node]) -> list[dict]:
    node = nodes.get("A.1")
    if not node:
        return []
    md = hexify(delatex(node.md))
    tables = parse_tables(md)
    if not tables:
        return []
    entries: list[dict] = []
    for row in tables[0][1:]:
        if len(row) >= 3:
            codes = HEXCODE_RE.findall(row[0])
            if not codes:
                continue
            desc = row[1]
            mnemonic = row[-1].strip()
            entries.append({"codes": codes, "range": " to " in row[0], "desc": desc, "mnemonic": mnemonic})
        elif len(row) == 1 and entries:
            entries[-1]["desc"] += " " + row[0]
    out = []
    for e in entries:
        desc = re.sub(r"\s+", " ", e["desc"]).strip()
        m = re.match(r"^(.+?)\s*(?=This NRC|This range|This counts|This value)", desc)
        if m:
            name = m.group(1)
        else:
            m = re.match(r"^(.*?[a-z)])(?=[A-Z][a-z])", desc)
            name = m.group(1) if m else desc.split(" ")[0]
        code = e["codes"][0]
        if "ISOSAEReserved" in name:
            name = "ISOSAEReserved"
        name = NRC_NAME_OVERRIDES.get(code, name).strip()
        out.append({
            "code": code,
            "end": e["codes"][1] if e["range"] and len(e["codes"]) > 1 else None,
            "name": name,
            "mnemonic": e["mnemonic"],
            "desc": desc[len(name):].strip() if desc.startswith(name) else desc,
            "services": [],
        })
    return out


def extract_services(nodes: dict[str, Node], order: list[str], nrcs: list[dict]) -> list[dict]:
    services = []
    nrc_by_code = {n["code"]: n for n in nrcs if not n["end"]}
    for nid in order:
        n = nodes[nid]
        if n.kind != "clause" or n.level != 1:
            continue
        m = SERVICE_RE.match(n.title.replace(SUB16, "16"))
        if not m:
            continue
        unit = nodes[n.parent] if n.parent else None
        nrc_codes: list[str] = []
        stack = list(n.children)
        while stack:
            cid = stack.pop(0)
            c = nodes[cid]
            if "negative response codes" in c.title.lower():
                for tbl in parse_tables(hexify(delatex(c.md))):
                    for row in tbl[1:]:
                        if row:
                            for code in HEXCODE_RE.findall(row[0])[:1]:
                                if code != "00" and code not in nrc_codes:
                                    nrc_codes.append(code)
            stack.extend(c.children)
        services.append({
            "sid": m.group(2),
            "name": m.group(1),
            "node": nid,
            "page": n.page,
            "unit": unit.id if unit else None,
            "unitTitle": unit.title if unit else None,
            "nrcs": nrc_codes,
        })
        for code in nrc_codes:
            if code in nrc_by_code:
                nrc_by_code[code]["services"].append(m.group(2))
    return services


def correct_pages(nodes: dict[str, Node], captions: dict[str, dict], pages: list[str]) -> int:
    """Outline destinations sometimes point at the bottom of the previous page; snap to the page whose text has the heading."""
    lines = [[norm(ln) for ln in p.splitlines()] for p in pages]

    def find(page: int, target: str) -> int | None:
        for p in (page, page + 1):
            if 1 <= p <= len(lines) and any(ln.startswith(target) for ln in lines[p - 1]):
                return p
        return None

    fixed = 0
    for n in nodes.values():
        if n.kind == "clause":
            target = norm(f"{n.num} {n.title.replace(SUB16, '16')}")[: len(norm(n.num)) + 10]
        elif n.kind == "annex":
            target = norm(f"Annex {n.id}")
        else:
            target = norm(n.title)
        p = find(n.page, target)
        if p and p != n.page:
            n.page = p
            fixed += 1
    for c in captions.values():
        target = norm(f"{c['kind']} {c['num']} {c['title'].replace(SUB16, '16')}")[:20]
        p = find(c["page"], target)
        if p and p != c["page"]:
            c["page"] = p
            fixed += 1
    return fixed


# --------------------------------------------------------------------------- main


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pdf", type=Path, default=DEFAULT_PDF)
    ap.add_argument("--md", type=Path, default=DEFAULT_MD)
    ap.add_argument("--out", type=Path, default=DEFAULT_DIR, help="dataset directory")
    ap.add_argument("--no-zh", action="store_true", help="skip merging viewer/i18n/zh into the dataset")
    args = ap.parse_args(argv)

    reader = PdfReader(str(args.pdf))
    rows = read_outline(reader)
    nodes, order, captions = build_nodes(rows)

    pages = [strip_header_footer(p.extract_text() or "") for p in reader.pages]
    pages_fixed = correct_pages(nodes, captions, pages)

    md_lines = args.md.read_text(encoding="utf-8").splitlines()
    aligned = align_markdown(nodes, order, md_lines)

    glue = build_glue_map(pages)
    nrcs = extract_nrcs(nodes)
    services = extract_services(nodes, order, nrcs)
    terms = extract_terms(nodes)
    extract_service_cards(nodes, order, services, pages, glue)

    page_norm = [norm(p) for p in pages]
    blocks_total = blocks_located = 0
    for idx, nid in enumerate(order):
        n = nodes[nid]
        if not n.md:
            continue
        n.md = transform_body(n.md, nodes, captions, glue)
        last = nodes[order[idx + 1]].page if idx + 1 < len(order) else len(pages)
        n.md, located = add_page_markers(n.md, n.page, max(n.page, last), page_norm)
        blocks_located += located
        blocks_total += sum(1 for b in re.split(r"\n\s*\n", n.md) if b.strip() and not b.startswith('<div class="pg"'))

    for key, cap in captions.items():
        anchor = anchor_id(key)
        owner = next((nid for nid in aligned if f'id="{anchor}"' in nodes[nid].md), None)
        if owner is None:
            owner = max((nid for nid in order if nodes[nid].page <= cap["page"]),
                        key=lambda x: (nodes[x].page, order.index(x)), default=None)
        cap["node"] = owner
        cap["anchor"] = anchor
        cap["inMarkdown"] = owner is not None and f'id="{anchor}"' in nodes[owner].md

    rel = lambda p: p.resolve().relative_to(REPO).as_posix()
    index = {
        "format": FORMAT,
        "meta": {
            "id": "ISO_14229-1-2020",
            "title": "ISO 14229-1:2020 Road vehicles — Unified diagnostic services (UDS) — Part 1: Application layer",
            "short": "ISO 14229-1:2020",
            "pdf": rel(args.pdf),
            "markdown": rel(args.md),
            "pageCount": len(reader.pages),
            "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "stats": {
                "outlineEntries": len(rows),
                "pagesCorrected": pages_fixed,
                "nodes": len(order),
                "alignedNodes": len(aligned),
                "tables": sum(1 for c in captions.values() if c["kind"] == "table"),
                "figures": sum(1 for c in captions.values() if c["kind"] == "figure"),
                "captionsInMarkdown": sum(1 for c in captions.values() if c["inMarkdown"]),
                "services": len(services),
                "nrcs": len(nrcs),
                "terms": len(terms),
                "glueFixes": len(glue),
                "blocks": blocks_total,
                "blocksLocated": blocks_located,
            },
        },
        "chapters": [],
        "captions": list(captions.values()),
        "services": services,
        "nrcs": nrcs,
        "terms": terms,
    }
    chapters: list[dict] = []
    for nid in order:
        n = nodes[nid]
        if n.parent is None:
            chapters.append({"root": nid, "nodes": []})
        elif not chapters or root_of(nodes, nid) != chapters[-1]["root"]:
            raise SystemExit(f"node {nid} is not contiguous with its top-level clause")
        chapters[-1]["nodes"].append({
            "id": n.id, "num": n.num, "title": n.title, "page": n.page, "kind": n.kind,
            "parent": n.parent, "level": n.level, "children": n.children,
            "blocks": encode_blocks(n.id, n.md),
        })
    Dataset(index, chapters, pages).write(args.out)

    st = index["meta"]["stats"]
    print(f"wrote {rel(args.out)}/ ({len(chapters)} clause files)")
    for k, v in st.items():
        print(f"  {k}: {v}")
    missing = [nid for nid in order if nodes[nid].md_line < 0]
    if missing:
        print(f"  unaligned ({len(missing)}): {', '.join(missing[:40])}{' …' if len(missing) > 40 else ''}")
    if not args.no_zh:
        print("merging Chinese translation memory:")
        return build_iso_viewer_i18n.build(args.out)
    return 0


def root_of(nodes: dict[str, Node], nid: str) -> str:
    while nodes[nid].parent is not None:
        nid = nodes[nid].parent
    return nid


if __name__ == "__main__":
    sys.exit(main())
