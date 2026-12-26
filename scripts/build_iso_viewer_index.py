"""Build an ISO viewer dataset (viewer/public/data/<stem>/, layout in iso_viewer_dataset.py).

Writes the English fields, then merges the document's Chinese translation memory in
viewer/i18n/<stem>/ (build_iso_viewer_i18n.build). A document without a memory directory
just gets empty Chinese fields.

Sources:
  - PDF outline + per-page text layer (authoritative structure / page numbers)
  - MinerU Markdown (readable body: tables, figures)

The PDF outline is the table of contents because MinerU drops headings. Markdown
chunks are aligned to outline entries by normalized title matching.

UDS-only extraction (services, NRC, service cards) runs for ISO 14229-1.
Other documents get the same reader dataset: outline, body, captions, terms.

Usage:
  uv run --project scripts scripts/build_iso_viewer_index.py
  uv run --project scripts scripts/build_iso_viewer_index.py ISO_13400-2-2019
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from pypdf import PdfReader

import build_iso_viewer_i18n
from iso_markdown_clean import (  # text-level cleaning, shared with normalize_iso_markdown.py
    SENTENCE_STARTERS,
    SUB16,
    WORD_RE,
    _ISO_RUNNING,
    _ROMAN_PAGE,
    _WATERMARK,
    build_glue_map,
    delatex,
    fix_glue,
    fix_sentence_space,
    hexify,
    norm,
    strip_header_footer,
)
from iso_pdf_tables import RebuildStats, rebuild_markdown
from iso_viewer_dataset import FORMAT, PAGE_MARK_RE, REPO, Dataset, dump, encode_blocks

DEFAULT_PDF = REPO / "autosar/dm/iso/ISO 14229-1-2020.pdf"
# The viewer reads the derived file: raw is MinerU's output, revised is raw + normalize + repair.
DEFAULT_MD = REPO / "autosar/dm/markdown/ISO_14229-1-2020/ISO_14229-1-2020.revised.md"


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
# Commands whose name stands for one character; the rest are structure and dropped.




def hex_title(s: str) -> str:
    return re.sub(r"\(([0-9A-F]{2,8})16\)", lambda m: f"({m.group(1)}{SUB16})", s)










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


def transform_body(md: str, nodes: dict[str, Node], captions: dict[str, dict], glue: dict[str, str],
                   pages: list[str], page: int) -> str:
    # `$$ … $$` spans several lines, so the LaTeX pass runs on the whole block of text.
    md = delatex(md)
    # A table flattened into one line by MinerU has no line breaks left for the per-line pass below.
    md = fix_sentence_space(fix_glue(md, glue))
    out = []
    for ln in md.split("\n"):
        raw = ln
        if raw.lstrip().startswith("#"):
            raw = raw.lstrip("#").strip()
            if raw.lower().startswith("annex ") or not raw:
                pass
            elif not CAPTION_RE.match(raw):
                raw = f"**{raw}**"
        raw = hexify(raw)
        if "<table" in raw:
            # Inside HTML a `\_` stays a literal backslash; only the Markdown text needs the escape.
            raw = raw.replace("\\_", "_")
        cm = CAPTION_RE.match(raw.strip("* "))
        if cm:
            key = f"{cm.group(1).lower()}:{cm.group(2)}"
            anchor = anchor_id(key)
            text = re.sub(r"\\([\\`*_{}[\]()#+\-.!|<>~])", r"\1", raw.strip("* "))
            # MinerU escapes the markup of a title's hex value (`&lt;sub&gt;16`); fold it back to `₁₆`.
            text = html.unescape(text)
            text = re.sub(r"<sub>\s*1\s*6\s*</sub>", SUB16, text)
            # `statusOfDT C = 26₁₆`: a word split by a stray maths group, with the spaces lost.
            text = re.sub(r"(?<=[A-Za-z])C(?=\s*=)", " C ", text)
            text = re.sub(r"\s*=\s*", " = ", text)
            text = re.sub(r"\s+", " ", text).strip()
            # The word split above leaves `statusOfDT C`; the PDF prints `statusOfDTC`.
            text = re.sub(r"\b(statusOfDT) C\b", r"\1C", text)
            raw = f'<p class="caption" id="{anchor}">{html.escape(text, quote=False)}</p>'
        else:
            raw = link_xrefs(raw, nodes, captions)
        out.append(raw)
    return "\n".join(out)


def add_continuation_notes(nodes: dict[str, Node], order: list[str], pages: list[str],
                           rows_pages: dict[str, dict[str, list[list]]]) -> dict[str, dict[str, list[list]]]:
    """The PDF's own `Table N (continued)` marks, as data: node → block → [[page, label], …].

    MinerU drops the line, so a table continuing on the next page looks like a new, unrelated table.
    Keeping the mark as metadata instead of Markdown text leaves every block — and so every
    translation key and fingerprint — exactly as it was, and lets the reader print the label in the
    language being read. Ownership comes from the row→page runs rather than "the block that starts on
    that page": several tables can share a page, and only the one whose rows straddle the break
    continues onto it.
    """
    cont = re.compile(r"^(Table|Figure)\s+([\w.]+)\s+\((?:continued|cont\.)\)\s*$")
    labels: dict[int, str] = {}
    for i, page_text in enumerate(pages, 1):
        for m in (cont.match(ln.strip()) for ln in page_text.splitlines()):
            if m:
                labels[i] = f"{m.group(1)} {m.group(2)} (continued)"
    out: dict[str, dict[str, list[list]]] = {}
    for nid, blocks in rows_pages.items():
        for k, runs in blocks.items():
            # `runs` is [[rowIndex, rowKey, page], …]; every page after the first is a continuation.
            for _i, _key, page in runs[1:]:
                label = labels.get(page)
                if not label:
                    continue
                notes = out.setdefault(nid, {}).setdefault(k, [])
                if not any(p == page for p, _l in notes):
                    notes.append([page, label])
    # A mark whose table does not resume in the converted text (Table 43: the continuation page holds
    # only the repeated caption) still belongs somewhere: the block that starts on that page.
    placed = {p for d in out.values() for notes in d.values() for p, _l in notes}
    for page, label in labels.items():
        if page in placed:
            continue
        for nid in order:
            n = nodes[nid]
            if n.page > page:
                break
            hit = None
            for k, block in enumerate(re.split(r"\n\s*\n", n.md)):
                pm = PAGE_MARK_RE.fullmatch(block.strip())
                if pm and int(pm.group(1)) == page:
                    hit = k
                    break
            if hit is not None:
                out.setdefault(nid, {}).setdefault(str(hit), []).append([page, label])
                break
    return out


def _block_norm(block: str) -> str:
    text = re.sub(r"<[^>]+>|!\[[^\]]*\]\([^)]*\)", " ", block).replace(SUB16, "16")
    return norm(html.unescape(text))


TRUNC_TAIL = re.compile(
    r"(?:\b(?:of|the|a|an|to|in|is|are|be|and|or|for|with|by|that|which|this|see|as|at|from|on|shall|can|may"
    r"|not|was|were|has|have|if|when|then|than|all|any|its|their|it|per|into|only|also|each|such|upon))"
    r"[.,;:]?$",
    re.I,
)
ROW_RE = re.compile(r"<tr>[\s\S]*?</tr>")
CELL_RE = re.compile(r"<td([^>]*)>([\s\S]*?)</td>")


def _norm_with_index(raw: str) -> tuple[str, list[int]]:
    """Lower-case alphanumeric form of `raw` plus, for each character, its index in `raw`."""
    out: list[str] = []
    idx: list[int] = []
    for i, ch in enumerate(raw):
        n = ch.lower()
        if "a" <= n <= "z" or "0" <= n <= "9":
            out.append(n)
            idx.append(i)
    return "".join(out), idx


def merge_split_cells(md: str) -> tuple[str, int]:
    """Join a table cell the converter carried over into the next row.

    MinerU restarts the row when a wrapped cell crosses a line, so `… corresponding to a` ends one row
    and `specific "Seed" value.` starts the next. When a cell ends mid-sentence and the following row's
    first cell is a lower-case continuation, the two cells are joined and the emptied row is dropped.
    """
    merged = 0
    rows = re.findall(r"<tr>[\s\S]*?</tr>", md)
    for prev, nxt in zip(rows, rows[1:]):
        last = re.findall(r"<td[^>]*>([\s\S]*?)</td>", prev)
        first = re.findall(r"<td[^>]*>([\s\S]*?)</td>", nxt)
        if not last or not first:
            continue
        a = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", last[-1])).strip()
        b = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", first[0])).strip()
        if not TRUNC_TAIL.search(a) or not b or not b[0].islower():
            continue
        merged += 1
        joined = prev.replace(last[-1], f"{last[-1].rstrip()} {first[0].lstrip()}".strip(), 1)
        remainder = nxt.replace(first[0], "", 1)
        if not re.search(r"<td[^>]*>[^<]*[A-Za-z0-9]", remainder):
            remainder = ""  # the row carried nothing but the continuation
        md = md.replace(prev + nxt, joined + remainder, 1)
    return md, merged


def drop_empty_rows(md: str) -> tuple[str, int]:
    """Remove table rows left with no text at all after a cell was rejoined with its row below."""
    dropped = 0

    def fix_table(m: re.Match) -> str:
        nonlocal dropped
        table = m.group(0)
        for row in re.findall(r"<tr>[\s\S]*?</tr>", table):
            cells = re.findall(r"<td[^>]*>([\s\S]*?)</td>", row)
            if cells and not any(re.sub(r"<[^>]+>|\s|&nbsp;", "", c) for c in cells):
                table = table.replace(row, "", 1)
                dropped += 1
        return table

    return re.sub(r"<table>[\s\S]*?</table>", fix_table, md), dropped


def merge_split_cells(md: str) -> tuple[str, int]:
    """Rejoin table rows the converter restarted in the middle of a wrapped paragraph.

    MinerU ends the row after the first line of a wrapped cell and puts the rest at the start of the
    next row, so one paragraph is split across cells. Two shapes occur in this document:

    * the next row holds only that continuation (the sentence is simply cut in two), and
    * the next row holds a continuation *and* another cell that continues the same paragraph.

    Both are verified against the PDF: the halves are one cell there. The join is refused when the
    continuation does not start lower-case, which is what separates it from a genuine new sub-row.
    """
    merged = 0

    def fix_table(m: re.Match) -> str:
        nonlocal merged
        table = m.group(0)
        rows = ROW_RE.findall(table)
        if len(rows) < 2:
            return table

        before = merged  # this table's own count, so an untouched table is returned unchanged
        out: list[str] = []
        i = 0
        while i < len(rows):
            row = rows[i]
            # Try to absorb following rows into this one. A merged row is re-examined against the
            # next row, which is what the old outer `while changed` loop did — but by walking the
            # rows once instead of rescanning the whole table after every join, which is quadratic
            # and made a long annex table take minutes.
            while i + 1 < len(rows):
                a_cells = CELL_RE.findall(row)
                b_cells = CELL_RE.findall(rows[i + 1])
                if not a_cells or not b_cells:
                    break
                a_text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", a_cells[-1][1])).strip()
                b_texts = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", c[1])).strip() for c in b_cells]
                head = b_texts[0] if b_texts else ""

                if len(b_cells) == 1 and re.search(r'rowspan="?[2-9]', row):
                    target = None
                    for idx_cell, (attrs, _c) in enumerate(a_cells):
                        if "rowspan" not in attrs:
                            target = idx_cell
                    if target is None:
                        break
                    joined = row.replace(
                        a_cells[target][1],
                        f"{a_cells[target][1].rstrip()} {b_cells[0][1].lstrip()}", 1)
                    # After the join this row holds the complete description, so no cell in it may
                    # still span the rows below (that is what shifted the columns).
                    row = re.sub(r'\s*rowspan="?\d+"?', "", joined)
                    merged += 1
                    i += 1
                    continue

                if not TRUNC_TAIL.search(a_text) or not head or not head[0].islower():
                    break
                # Only a single-cell row is a plain continuation; leaving it in place is better than
                # inventing a cell layout the PDF does not have.
                if len(b_cells) != 1:
                    break
                row = row.replace(
                    a_cells[-1][1], f"{a_cells[-1][1].rstrip()} {b_cells[0][1].lstrip()}", 1)
                merged += 1
                i += 1
            out.append(row)
            i += 1

        if merged == before:
            return table
        # Rebuild the table from the rows, keeping anything outside them untouched.
        head = table[: table.find(rows[0])]
        tail = table[table.rfind(rows[-1]) + len(rows[-1]) :]
        return head + "\n".join(out) + tail

    return re.sub(r"<table>[\s\S]*?</table>", fix_table, md), merged


def drop_empty_rows(md: str) -> tuple[str, int]:
    """Remove table rows left with no text at all after a cell was rejoined with its row below."""
    dropped = 0

    def fix_table(m: re.Match) -> str:
        nonlocal dropped
        table = m.group(0)
        for row in ROW_RE.findall(table):
            cells = CELL_RE.findall(row)
            if cells and not any(re.sub(r"<[^>]+>|\s|&nbsp;", "", c[1]) for c in cells):
                table = table.replace(row, "", 1)
                dropped += 1
        return table

    return re.sub(r"<table>[\s\S]*?</table>", fix_table, md), dropped


def _bold_cache_path(pdf: Path) -> Path | None:
    """Where the per-page bold phrases of one PDF are cached.

    Keyed by the file's size and modification time, so an updated PDF misses the cache instead of
    being read from stale data.
    """
    try:
        stat = pdf.stat()
    except OSError:
        return None
    key = f"{pdf.stem}-{stat.st_size}-{int(stat.st_mtime)}"
    return REPO / ".tmp_cache" / f"bold-{key}.json"


def read_bold_text(pdf, pages: list[str]) -> list[set[str]]:
    """Bold phrase per page, read from the font of each text run in the PDF text layer.

    A cell's parameter name is set in a bold face (`Cambria-Bold`) and its prose in a regular one
    (`Cambria`). MinerU drops that distinction, so it is recovered here. A phrase is a run of
    consecutive bold fragments; whitespace and case are folded by `norm`.

    Reading the font of every run over 480 pages is the slowest step of a build (pypdf re-parses
    each page's content stream). The result depends on the PDF alone, so it is cached on disk and
    only recomputed when the file changes.
    """
    if isinstance(pdf, (str, Path)):
        cached = _bold_cache_path(Path(pdf))
        if cached and cached.exists():
            raw = json.loads(cached.read_text(encoding="utf-8"))
            return [set(page) for page in raw]
    reader = pdf if hasattr(pdf, "pages") else PdfReader(str(pdf))
    out: list[set[str]] = []
    for page in reader.pages:
        runs: list[tuple[str, bool]] = []

        def visit(text, cm, tm, font_dict, font_size, _runs=runs):
            base = str((font_dict or {}).get("/BaseFont") or "").lower()
            _runs.append((text, "bold" in base))

        page.extract_text(visitor_text=visit)
        phrases: set[str] = set()
        buf: list[str] = []
        for text, bold in runs + [("", False)]:
            keeps_going = bold and text.strip()
            if keeps_going:
                buf.append(text.strip())
                continue
            if buf:
                phrase = norm(" ".join(buf))
                if 4 <= len(phrase) <= 160:
                    phrases.add(phrase)
                    # A bold run often continues into the next column of the same table row
                    # (`requestOutOfRange` + `ROOR`); each word prefix is a usable phrase too.
                    for cut in range(4, len(phrase) + 1):
                        phrases.add(phrase[:cut])
                buf = []
        out.append(phrases)
    if isinstance(pdf, (str, Path)):
        cached = _bold_cache_path(Path(pdf))
        if cached:
            cached.parent.mkdir(parents=True, exist_ok=True)
            cached.write_text(
                json.dumps([sorted(p) for p in out], ensure_ascii=False), encoding="utf-8"
            )
    return out


def bold_title_lines(md: str, bold: list[set[str]], page: int, end: int | None = None) -> tuple[str, int]:
    """Split `**name** prose` out of a table cell whose parameter name ran into its description.

    A cell qualifies only when the whole leading phrase is printed bold in the PDF — the parameter
    name — and prose follows it directly. A cell that merely *starts* with a bold word (`Server`,
    `Address-ing` in a header row) is left alone.
    """
    fixed = 0
    candidates: set[str] = set()
    # A node can span several pages (an annex table often runs over four); take them all.
    last = end if end is not None else page + 4
    for p in range(max(1, page - 1), min(len(bold), last) + 1):
        candidates |= bold[p - 1]

    def move_trailing_title(cell_match: re.Match, next_match: re.Match) -> tuple[str, str] | None:
        """`… value. securityAccessDataRecord` + `This parameter record …` → title belongs to the next cell."""
        tail_cell, head_cell = cell_match.group(2), next_match.group(2)
        if "<b>" in tail_cell or "<b>" in head_cell:
            return None
        tail_text = html.unescape(re.sub(r"<[^>]+>", " ", tail_cell)).strip()
        head_text = html.unescape(re.sub(r"<[^>]+>", " ", head_cell)).strip()
        if not re.match(r"(?:The|This|A|An|It|In|For|When|If|Used|Indicates|Contains|Values?|Defined|Requests?|Identifies|Refer|See)\b", head_text):
            return None
        words = tail_text.split()
        for cut in range(min(9, len(words) - 1), 0, -1):
            phrase = " ".join(words[-cut:]).strip()
            if norm(phrase) not in candidates:
                continue
            kept = " ".join(words[:-cut]).strip()
            return (kept, phrase, head_text) if kept else None
        return None

    # Order matters: move a misplaced title first, then bold the titles of the reordered cells.
    cells = list(re.finditer(r"<td([^>]*)>([\s\S]*?)</td>", md))
    for prev, nxt in zip(cells, cells[1:]):
        moved = move_trailing_title(prev, nxt)
        if not moved:
            continue
        kept, phrase, head_text = moved
        md = md.replace(prev.group(0), f"<td{prev.group(1)}>{html.escape(kept)}</td>", 1)
        md = md.replace(nxt.group(0), f"<td{nxt.group(1)}>{html.escape(phrase)} {html.escape(head_text)}</td>", 1)
        fixed += 1
        cells = list(re.finditer(r"<td([^>]*)>([\s\S]*?)</td>", md))

    def fix_cell(m: re.Match) -> str:
        nonlocal fixed
        attrs, inner = m.group(1), m.group(2)
        if "<b>" in inner:
            return m.group(0)
        if "<br" in inner:
            # Glue already split the title onto its own line; bold that line when the PDF did.
            head, br, tail = re.split(r"(<br\s*/?>)", inner, maxsplit=1)
            head_text = html.unescape(re.sub(r"<[^>]+>", " ", head)).strip()
            if norm(head_text) in candidates and re.search(r"[a-z][A-Z]|_", head_text) and tail.strip():
                fixed += 1
                return f"<td{attrs}><b>{html.escape(head_text)}</b>{br}{tail}"
            return m.group(0)
        text = html.unescape(re.sub(r"<[^>]+>", " ", inner))
        # Shape 1: the bold name ran straight into the sentence (`requestOutOfRangeThis NRC …`),
        # so there is no space to split on — match a known bold phrase as a prefix instead.
        # The candidate set holds every prefix of every bold run (thousands of entries), so it is
        # searched by walking the cell's own prefixes and testing membership: scanning the set per
        # cell instead makes a large annex table take minutes.
        flat = norm(text)
        if re.match(r"[A-Za-z]", text):
            longest = 0
            for length in range(min(len(flat), 160), 7, -1):
                if flat[:length] in candidates:
                    longest = length
                    break
            if longest:
                phrase = flat[:longest]
                # Recover the original spelling and the character position where the phrase ends.
                consumed = 0
                pos = 0
                for pos, ch in enumerate(text):
                    if ch.isalnum():
                        consumed += 1
                    if consumed >= len(phrase):
                        break
                raw_head = text[: pos + 1]
                rest = text[pos + 1 :].strip()
                if rest and re.match(r"(?:The|This|A|An|It|In)\b", rest):
                    fixed += 1
                    return f"<td{attrs}><b>{html.escape(raw_head.strip())}</b><br>{html.escape(rest)}</td>"
        words = text.split()
        # Try the longest bold phrase first: the PDF marks exactly the parameter name.
        for cut in range(min(9, len(words) - 1), 0, -1):
            candidate = " ".join(words[:cut]).strip()
            # A title does not open on `)` or close on punctuation; the bold run sometimes carries
            # the neighbouring bracket or comma along.
            lead_off = ""
            while candidate and candidate[0] in ").,;:":
                lead_off += candidate[0]
                candidate = candidate[1:].lstrip()
            trailing = ""
            while candidate and candidate[-1] in ",.;:":
                trailing = candidate[-1] + trailing
                candidate = candidate[:-1].rstrip()
            key = norm(candidate)
            if len(key) < 6 or key not in candidates:
                continue
            # The parameter names this rule restores are identifiers (`memorySize`,
            # `addressAndLengthFormatIdentifier`) set in bold *followed by prose in the same cell*.
            # Ordinary header words (`message`, `address`) and bullet items (`- DoIP entity …`) are not.
            if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_ ()/#,.\-]{1,48}", candidate):
                continue
            if not re.search(r"[a-z][A-Z]|_", candidate):
                continue
            if candidate.startswith("-"):
                continue
            rest = " ".join(words[cut:]).strip()
            # Prose must follow: a sentence, not another table value.
            if not re.match(r"(?:The|This|A|An|It|In|For|When|If|Used|Indicates|Contains|Values?|Defined|Requests?|Identifies|Refer|See)\b", rest):
                continue
            fixed += 1
            body = f"{lead_off} {trailing} {rest}".replace("  ", " ").strip()
            return f"<td{attrs}><b>{html.escape(candidate)}</b><br>{html.escape(body)}</td>"
        return m.group(0)

    return re.sub(r"<td([^>]*)>([\s\S]*?)</td>", fix_cell, md), fixed


def repair_table_cells(md: str, pages: list[str], page: int) -> tuple[str, int]:
    """Restore table cells the converter cut at a line break.

    MinerU sometimes keeps the first line of a wrapped cell and drops the rest. When a cell ends
    mid-sentence, the PDF text right after that fragment holds the rest of the sentence, so it is put
    back inside the cell. The search folds punctuation and hex spellings, so a curly quote or a
    `27₁₆` in the PDF still matches the cell.
    """
    fixed = 0
    window = []
    for p in range(max(1, page), min(len(pages), page + 2) + 1):
        page_norm, page_idx = _norm_with_index(re.sub(r"\s+", " ", pages[p - 1]))
        window.append((p, page_norm, page_idx))
    # Normalising the whole block once: doing it per candidate cell made the pass quadratic, which
    # is what turned a long table into a multi-minute build.
    md_flat = re.sub(r"\s+", " ", md)
    md_norm, _ = _norm_with_index(md_flat)

    def fix_cell(m: re.Match) -> str:
        nonlocal fixed
        attrs, inner = m.group(1), m.group(2)
        text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", inner))).strip()
        if len(text) < 30 or not TRUNC_TAIL.search(text):
            return m.group(0)
        head_norm, _ = _norm_with_index(text)
        tail = head_norm[-40:]
        if len(tail) < 30:
            return m.group(0)
        for _p, page_norm, page_idx in window:
            at = page_norm.find(tail)
            if at < 0:
                continue
            # Position in the original page text just after the matched fragment.
            after = page_idx[at + len(tail) - 1] + 1
            raw_rest = re.sub(r"\s+", " ", pages[_p - 1])[after : after + 240]
            stop = re.search(r"[.;](?:\s|$)", raw_rest)
            extra = (raw_rest[: stop.start() + 1] if stop else "").strip()
            extra = re.sub(r"^[\s.,;:]+", "", extra)
            if not extra or len(extra) > 200:
                continue
            if _norm_with_index(extra)[0] in md_norm:
                return m.group(0)  # the continuation is already rendered somewhere in this block
            fixed += 1
            glue = "" if re.match(r"^[.,;:)\]]", extra) or inner.rstrip().endswith((" ", "(", "[", "/")) else " "
            return f"<td{attrs}>{inner.rstrip()}{glue}{html.escape(extra)}</td>"
        return m.group(0)

    return re.sub(r"<td([^>]*)>([\s\S]*?)</td>", fix_cell, md), fixed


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


ROW_TR_RE = re.compile(r"<tr>[\s\S]*?</tr>")
ROW_CELL_RE = re.compile(r"<t[dh][^>]*>([\s\S]*?)</t[dh]>")
TABLE_RE = re.compile(r"<table>[\s\S]*?</table>")


def page_key(text: str) -> str:
    """Comparable form of a passage for row→page lookups (the viewer applies the same rule)."""
    s = html.unescape(re.sub(r"<[^>]+>", " ", text))
    s = unicodedata.normalize("NFKC", s).lower()
    return re.sub(r"[^a-z0-9]", "", s)


def _row_probes(row: str) -> list[str]:
    """Search keys for one table row, taken from its cells (a row is only as unique as its text)."""
    cells = [page_key(c) for c in ROW_CELL_RE.findall(row)]
    out: list[str] = []
    for c in cells:
        if len(c) >= 24:
            out.append(c[:56])
            # A cell wide enough to wrap over a page break also starts its next line on the next page.
            if len(c) >= 90:
                out.append(c[len(c) // 2 : len(c) // 2 + 48])
    if not out:
        joined = page_key(" ".join(ROW_CELL_RE.findall(row)))
        if len(joined) >= 12:
            out.append(joined[:40])
    return out


PIPE_ROW_RE = re.compile(r"^\|(.+)\|\s*$", re.M)
PIPE_SEP_RE = re.compile(r"^\|[\s:|-]+\|\s*$")


def _pipe_rows(block: str) -> list[str]:
    """Data rows of the pipe tables in a block, as `a | b | c` text (MinerU uses them for some tables)."""
    rows = []
    for m in PIPE_ROW_RE.finditer(block):
        line = m.group(0).strip()
        if PIPE_SEP_RE.match(line):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if any(cells):
            rows.append(" | ".join(cells))
    return rows


def _table_rows(md: str) -> list[str]:
    """Rows of every table in the block: HTML `<tr>` first, then the pipe tables MinerU also emits.

    Both forms are reduced to their cell text, so the row key the viewer computes from the rendered
    row matches the one stored here whatever the source markup was.
    """
    rows = ROW_TR_RE.findall(md)
    rows += _pipe_rows(md)
    return rows


def table_row_pages(md: str, start: int, limit: int, page_norm: list[str]) -> list[tuple[str, int]]:
    """Where each new PDF page begins inside the tables of one block.

    A block gets a single `<div class="pg">` marker, but Table A.1 is one block running p402–411, so
    without this the reading position, the page badge and PDF-follow all stay on the first page of a
    ten-page table. Each row is located by its own text, searching forward from the previous row and
    never backwards, so a repeated value cannot drag the mapping up the table.

    Returns `[(row key, page), …]`: the page a row starts on, only where that page differs from the row
    above. The key is the row's normalized text — the reader also falls back to the row index, so a
    translated table (whose text differs entirely) still lands on the right page.
    """
    runs: list[tuple[int, str, int]] = []
    cur = start
    for idx, row in enumerate(_table_rows(md)):
        probes = _row_probes(row)
        found = None
        if probes:
            for p in range(cur, min(limit, len(page_norm)) + 1):
                page = page_norm[p - 1]
                if any(x in page for x in probes):
                    found = p
                    break
        if found:
            cur = max(cur, found)
        key = page_key(row)[:40]
        if not runs or runs[-1][2] != cur:
            runs.append((idx, key, cur))
    # A single page means the table does not span a break: nothing to locate.
    return runs if len({p for _i, _k, p in runs}) > 1 else []


def block_row_pages(md: str, first: int, last: int, page_norm: list[str]) -> dict[str, list[list]]:
    """Row→page runs of one node's spanning tables, keyed by block index (see `encode_blocks`)."""
    out: dict[str, list[list]] = {}
    cur = first
    for k, block in enumerate(re.split(r"\n\s*\n", md)):
        pm = PAGE_MARK_RE.fullmatch(block.strip())
        if pm:
            cur = int(pm.group(1))
            continue
        if "<table" not in block and not _pipe_rows(block):
            continue
        runs = table_row_pages(block, cur, max(cur, last), page_norm)
        if runs:
            out[str(k)] = [[i, key, page] for i, key, page in runs]
    return out


def _section_md(nodes: dict[str, Node], nid: str) -> str:
    """A clause plus the markdown of its outline children (definitions often live in 3.x / 4.x)."""
    if nid not in nodes:
        return ""
    parts = [nodes[nid].md]
    for child in nodes[nid].children:
        parts.append(_section_md(nodes, child))
    return "\n".join(parts)


def _abbr_line(ln: str) -> tuple[str, str] | None:
    if ln.startswith("|"):
        cells = [c.strip() for c in ln.strip().strip("|").split("|")]
        if len(cells) < 2 or not cells[0] or not cells[1] or re.fullmatch(r"[:\- ]+", cells[0]):
            return None
        term, defin = cells[0], cells[1]
        if re.fullmatch(r"[A-Za-z][A-Za-z0-9./() \-]{0,24}", term) and sum(ch.isupper() for ch in term) >= 2:
            return term, defin
        return None
    m = re.match(r"^([A-Z][A-Za-z0-9_./\-]*[A-Za-z0-9])\s+(.+?)\s*$", ln)
    if m and m.group(1).upper() == m.group(1) and len(m.group(1)) >= 2:
        return m.group(1), m.group(2)
    return None


def extract_terms(nodes: dict[str, Node]) -> list[dict]:
    terms: list[dict] = []
    if "3" in nodes:
        lines = [ln.strip() for ln in _section_md(nodes, "3").splitlines()]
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
        seen: set[str] = set()
        # A two-column HTML table (13400 4.1 / 4.2) reads like pipe rows.
        md4 = re.sub(
            r"<tr>\s*<td>(.*?)</td>\s*<td>(.*?)</td>\s*</tr>",
            lambda m: f"\n| {html.unescape(m.group(1))} | {html.unescape(m.group(2))} |\n",
            _section_md(nodes, "4"),
        )
        for ln in md4.splitlines():
            got = _abbr_line(ln.replace("\\_", "_").strip())
            if got and got[0] not in seen:
                seen.add(got[0])
                terms.append({"term": got[0], "alias": [], "def": got[1], "ref": "4", "kind": "abbr"})
    return terms


SUBFUNC_LINE_RE = re.compile(
    r"^([0-9A-F]{2})16(?:\s*(?:to|–|-)\s*([0-9A-F]{2})16)?\s+([A-Za-z][A-Za-z0-9_]*)\s+.*?\b(M|U|C\d?)\s+"
    r"(?:[a-z][\w-]*\s+|-\s+)?([A-Z][A-Z0-9_]*)$"
)


def _clean_cell(c: str) -> str:
    c = re.sub(r"\s+", " ", html.unescape(c)).strip()
    return c


_P_CAPTION_RE = re.compile(r'<p class="caption"[^>]*>\s*(Table|Figure)\s+([\w.]+)\s+[—–-]\s*(.*?)</p>', re.S)


def _caption_tables(md: str) -> list[tuple[str, list[list[str]]]]:
    """(caption, rows) pairs for HTML / pipe tables directly preceded by a caption.

    The caption can be either a bare `Table N — …` line or the `<p class="caption">` wrapper the
    converter emits (the reader uses the latter, and most message tables are in that form).
    """
    out = []
    lines = md.split("\n")
    for i, ln in enumerate(lines):
        is_pipe = ln.startswith("|")
        if "<table>" not in ln and not is_pipe:
            continue
        if is_pipe and i > 0 and lines[i - 1].startswith("|"):
            continue
        cap = next((lines[k].strip() for k in range(i - 1, max(-1, i - 3), -1) if lines[k].strip()), "")
        # Unwrap <p class="caption">…</p> so the title is what the regexes below see.
        if cap.startswith("<p"):
            m = _P_CAPTION_RE.search(cap)
            cap = f"{m.group(1)} {m.group(2)} — {m.group(3).strip()}" if m else cap
        if is_pipe:
            end = i
            while end < len(lines) and lines[end].startswith("|"):
                end += 1
            block = "\n".join(lines[i:end])
        else:
            # A MinerU table can span many lines (`<table>` … rows … `</table>`), not just one; take
            # the whole element so parse_tables sees every row.
            end = i
            if "</table>" not in lines[i]:
                j = i + 1
                while j < len(lines) and "</table>" not in lines[j]:
                    j += 1
                end = min(j + 1, len(lines))
            block = "\n".join(lines[i:end])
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
            """Pull the "… message definition" tables of one direction out of the service subtree.

            The caption is what carries the wording, and the standards are not consistent about it:
            most services say `Positive response message definition`, Authentication says `Response
            message definition`. Node titles are just clause numbers, so matching on them found
            nothing. Examples (`… request message flow example #1`) are excluded on purpose — they are
            illustrations, not the message layout.
            """
            out = []
            if kind == "Request":
                # `Request` must not match `RequestRoutineResults`.
                pat = re.compile(r"^\s*Request\s+message\s+definition\b", re.I)
            else:
                # `Positive response message definition` and `Response message definition`.
                pat = re.compile(r"^\s*(?:Positive\s+)?Response\s+message\s+definition\b", re.I)
            for i in ids:
                for cap, rows in _caption_tables(clean(nodes[i].md)):
                    title = re.sub(r"^Table\s+[\w.]+\s*[—–-]\s*", "", cap).strip()
                    if not pat.match(title):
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
        s["responses"] = messages("Response")


_BODY_CAPTION_RE = re.compile(
    r'<p class="caption" id="([^"]+)">(Table|Figure)\s+([\w.]+)\s+[—–-]\s*(.*?)</p>'
)


def harvest_body_captions(nodes: dict[str, Node], order: list[str], captions: dict[str, dict]) -> None:
    """Outline bookmarks often omit tables and figures; pick up the caption paragraphs written into the body."""
    for nid in order:
        n = nodes[nid]
        page = n.page
        for block in re.split(r"\n\s*\n", n.md):
            marked = re.fullmatch(r'<div class="pg" data-page="(\d+)"></div>', block.strip())
            if marked:
                page = int(marked.group(1))
                continue
            for m in _BODY_CAPTION_RE.finditer(block):
                kind, num = m.group(2).lower(), m.group(3)
                key = f"{kind}:{num}"
                if key in captions:
                    continue
                title = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", m.group(4)))).strip()
                captions[key] = {
                    "id": key, "kind": kind, "num": num, "title": title, "page": page,
                }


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


# --------------------------------------------------------------------------- documents


# id → sources and the label shown in the viewer. profile "uds" adds service / NRC extraction;
# every document merges its own translation memory in viewer/i18n/<id>/.
DOCUMENTS: dict[str, dict] = {
    "ISO_14229-1-2020": {
        "title": "ISO 14229-1:2020 Road vehicles — Unified diagnostic services (UDS) — Part 1: Application layer",
        "short": "ISO 14229-1:2020",
        "subtitle": "UDS · 应用层",
        "pdf": DEFAULT_PDF,
        "md": DEFAULT_MD,
        "profile": "uds",
    },
    "ISO_13400-2-2019": {
        "title": (
            "ISO 13400-2:2019 Road vehicles — Diagnostic communication over Internet Protocol (DoIP) "
            "— Part 2: Transport protocol and network layer services"
        ),
        "short": "ISO 13400-2:2019",
        "subtitle": "DoIP · 传输协议与网络层",
        "pdf": REPO / "autosar/dm/iso/ISO 13400-2-2019.pdf",
        "md": REPO / "autosar/dm/markdown/ISO_13400-2-2019/ISO_13400-2-2019.revised.md",
        "profile": "generic",
    },
}


def write_catalog() -> None:
    """viewer/public/data/catalog.json — one entry per dataset that is already on disk."""
    data_root = REPO / "viewer/public/data"
    specs = []
    for doc_id, doc in DOCUMENTS.items():
        if (data_root / doc_id / "index.json").exists():
            specs.append({
                "id": doc_id,
                "short": doc["short"],
                "subtitle": doc["subtitle"],
                "title": doc["title"],
            })
    dump(data_root / "catalog.json", {"specs": specs})


# --------------------------------------------------------------------------- main


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("spec", nargs="?", default="ISO_14229-1-2020", choices=sorted(DOCUMENTS),
                    help="which document to build (default: ISO 14229-1)")
    ap.add_argument("--pdf", type=Path, help="override the PDF path")
    ap.add_argument("--md", type=Path, help="override the Markdown path")
    ap.add_argument("--out", type=Path, help="dataset directory (default: viewer/public/data/<spec>)")
    ap.add_argument("--no-zh", action="store_true", help="skip merging the translation memory in viewer/i18n/<spec>/")
    ap.add_argument(
        "--rebuild-tables",
        action="store_true",
        help="re-read tables from the PDF before building (overrides reviewed tables in the Markdown)",
    )
    args = ap.parse_args(argv)
    doc = DOCUMENTS[args.spec]
    pdf = args.pdf or doc["pdf"]
    md_path = args.md or doc["md"]
    out = args.out or (REPO / "viewer/public/data" / args.spec)

    reader = PdfReader(str(pdf))
    rows = read_outline(reader)
    nodes, order, captions = build_nodes(rows)

    pages = [strip_header_footer(p.extract_text() or "") for p in reader.pages]
    pages_fixed = correct_pages(nodes, captions, pages)
    bold = read_bold_text(reader, pages)

    # The Markdown is read as it stands. Rebuilding tables from the PDF here would undo the
    # reviewed passes: those patches are already in the file, and the automatic reader cannot know
    # about a hand-checked cell. Run `iso_pdf_tables.py --apply` as its own step instead.
    md_text = md_path.read_text(encoding="utf-8")
    if args.rebuild_tables:
        md_text, table_stats = rebuild_markdown(md_text, pages, pdf)
    else:
        table_stats = RebuildStats()
    md_lines = md_text.splitlines()
    aligned = align_markdown(nodes, order, md_lines)

    glue = build_glue_map(pages)
    if doc["profile"] == "uds":
        nrcs = extract_nrcs(nodes)
        services = extract_services(nodes, order, nrcs)
        extract_service_cards(nodes, order, services, pages, glue)
    else:
        nrcs, services = [], []
    terms = extract_terms(nodes)

    page_norm = [norm(p) for p in pages]
    blocks_total = blocks_located = cells_repaired = bold_titles = 0
    rows_pages: dict[str, dict[str, list[list]]] = {}
    for idx, nid in enumerate(order):
        n = nodes[nid]
        if not n.md:
            continue
        n.md = transform_body(n.md, nodes, captions, glue, pages, n.page)
        last = nodes[order[idx + 1]].page if idx + 1 < len(order) else len(pages)
        n.md, repaired = repair_table_cells(n.md, pages, n.page)
        cells_repaired += repaired
        n.md, rejoined = merge_split_cells(n.md)
        cells_repaired += rejoined
        n.md, dropped = drop_empty_rows(n.md)
        cells_repaired += dropped
        # The bold parameter-name cells are a UDS-spec convention (data-parameter definition tables);
        # the DoIP document sets nothing that way, so the rule is only applied to the UDS profile.
        if doc["profile"] == "uds":
            n.md, titled = bold_title_lines(n.md, bold, n.page, last)
            bold_titles += titled
        n.md, located = add_page_markers(n.md, n.page, max(n.page, last), page_norm)
        blocks_located += located
        blocks_total += sum(1 for b in re.split(r"\n\s*\n", n.md) if b.strip() and not b.startswith('<div class="pg"'))
        runs = block_row_pages(n.md, n.page, max(n.page, last), page_norm)
        if runs:
            rows_pages[nid] = runs

    cont_notes = add_continuation_notes(nodes, order, pages, rows_pages)
    harvest_body_captions(nodes, order, captions)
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
            "id": args.spec,
            "title": doc["title"],
            "short": doc["short"],
            "subtitle": doc["subtitle"],
            "pdf": rel(pdf),
            "markdown": rel(md_path),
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
                "cellsRepaired": cells_repaired,
                "boldTitles": bold_titles,
                "tablesRebuilt": table_stats.replaced,
                "continuationNotes": sum(len(v) for d in cont_notes.values() for v in d.values()),
                "rowPageMaps": len(rows_pages),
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
            **({"tablePages": rows_pages[n.id]} if rows_pages.get(n.id) else {}),
            **({"contNotes": cont_notes[n.id]} if cont_notes.get(n.id) else {}),
        })
    Dataset(index, chapters, pages).write(out)
    write_catalog()

    st = index["meta"]["stats"]
    print(f"wrote {rel(out)}/ ({len(chapters)} clause files)")
    for k, v in st.items():
        print(f"  {k}: {v}")
    missing = [nid for nid in order if nodes[nid].md_line < 0]
    if missing:
        print(f"  unaligned ({len(missing)}): {', '.join(missing[:40])}{' …' if len(missing) > 40 else ''}")
    memory = build_iso_viewer_i18n.I18N_ROOT / args.spec
    if args.no_zh or not memory.is_dir():
        print(f"no Chinese translation memory at {memory.relative_to(REPO).as_posix()}; Chinese fields left empty")
        return 0
    print(f"merging Chinese translation memory ({memory.relative_to(REPO).as_posix()}):")
    build_iso_viewer_i18n.set_spec(args.spec)
    return build_iso_viewer_i18n.build(out)


def root_of(nodes: dict[str, Node], nid: str) -> str:
    while nodes[nid].parent is not None:
        nid = nodes[nid].parent
    return nid


if __name__ == "__main__":
    sys.exit(main())
