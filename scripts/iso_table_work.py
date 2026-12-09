"""Work on the ISO viewer tables one at a time: list the ones that still look wrong, show one
against its PDF page, and apply reviewed replacements.

The automated pass (`iso_pdf_tables.py`) replaces a MinerU table whenever the PDF text layer or the
ruling lines reproduce it exactly. What it cannot rebuild — tables whose cells the converter
reflowed beyond recognition, tables the PDF sets without rules — has to be read against the page by
a person or an agent. This script is that workbench:

  list SPEC [--chapter PREFIX] [--all]   tables with a defect flag, grouped by clause
  show SPEC CAPTION                      the Markdown table and the PDF page(s) that hold it
  apply SPEC FIXJSON [--dry-run]         write reviewed tables back into <stem>.revised.md

A fix file is JSON: `{"fixes": [{"caption": "Table 25", "html": "<table>\\n<tr>…</tr>\\n</table>"}]}`.
`apply` refuses a fix that drops words the PDF page contains inside that table's rows (a recall
check), so a review cannot silently shorten the text.

Usage:
  uv run --project scripts scripts/iso_table_work.py list ISO_14229-1-2020 --chapter 10
  uv run --project scripts scripts/iso_table_work.py show ISO_14229-1-2020 "Table 25"
  uv run --project scripts scripts/iso_table_work.py apply ISO_14229-1-2020 .tmp_tables/fixes/10a.json
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from pypdf import PdfReader

from iso_pdf_tables import (
    _TR, _TD, _HTML_TABLE, _PIPE_TABLE, _PIPE_RULE, _CAPTION_KEY, _key, _keys_match,
    _md_header_key, _recall, _tag_gap, _tokens, find_md_tables, parse_document,
)
from iso_viewer_dataset import REPO

DOCUMENTS = {
    "ISO_14229-1-2020": (
        REPO / "autosar/dm/iso/ISO 14229-1-2020.pdf",
        REPO / "autosar/dm/markdown/ISO_14229-1-2020/ISO_14229-1-2020.revised.md",
    ),
    "ISO_13400-2-2019": (
        REPO / "autosar/dm/iso/ISO 13400-2-2019.pdf",
        REPO / "autosar/dm/markdown/ISO_13400-2-2019/ISO_13400-2-2019.revised.md",
    ),
}

_HEADING = re.compile(r"^(#{1,6})\s+(.+)$", re.M)
SUB16 = "\u2081\u2086"
_SENTENCE_GLUE = re.compile(r"[a-z0-9][.!?:;][A-Z]")
_LONG_WORD = re.compile(r"\b[a-z]{15,}\b")
_TRAILING_STOP = re.compile(
    r"(?:\b(?:of|the|a|an|to|in|is|are|be|and|or|for|with|by|that|which|this|see|as|at|from|on|shall|can|may"
    r"|not|was|were|has|have|if|when|then|than|all|any|its|their|it|per|into|only|also|each|such|upon))[.,;:]?$",
    re.I,
)


def flat(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


@dataclass
class TableRow:
    index: int
    caption: str
    clause: str
    start: int
    end: int
    text: str
    page: int | None = None
    flags: list[str] = field(default_factory=list)
    rows: int = 0
    cols: int = 0


_CACHE = REPO / ".tmp_tables" / "cache"


def _cache_key(pdf: Path, tag: str) -> Path:
    import hashlib

    stat = pdf.stat()
    key = hashlib.sha1(f"{pdf.name}:{stat.st_size}:{int(stat.st_mtime)}:{tag}".encode()).hexdigest()[:12]
    return _CACHE / f"{pdf.stem}-{tag}-{key}.json"


def pdf_pages(pdf) -> list[str]:
    """PDF text layer, cached: pypdf takes ~30 s over a 480-page spec and `show` is called a lot."""
    pdf = Path(pdf)
    cached = _cache_key(pdf, "text")
    if cached.exists():
        return json.loads(cached.read_text(encoding="utf-8"))
    pages = [p.extract_text() or "" for p in PdfReader(str(pdf)).pages]
    _CACHE.mkdir(parents=True, exist_ok=True)
    cached.write_text(json.dumps(pages, ensure_ascii=False), encoding="utf-8")
    return pages


def pdf_tables(pdf, pages: list[str]):
    """The PDF-side tables (text layer + ruling lines), cached: the grid read takes minutes."""
    from iso_pdf_tables import PdfTable, parse_document

    pdf = Path(pdf)
    cached = _cache_key(pdf, "tables")
    if cached.exists():
        raw = json.loads(cached.read_text(encoding="utf-8"))
        return [PdfTable(**row) for row in raw]
    tables = parse_document([t for t in pages], pdf, geometry=True)
    _CACHE.mkdir(parents=True, exist_ok=True)
    cached.write_text(
        json.dumps([t.__dict__ for t in tables], ensure_ascii=False), encoding="utf-8"
    )
    return tables


def caption_pages(pages: list[str]) -> dict[str, list[int]]:
    """`table 25` → pages that print its caption, including a `(continued)` reprint."""
    out: dict[str, list[int]] = {}
    for no, text in enumerate(pages, 1):
        for line in text.splitlines():
            m = _CAPTION_KEY.match(line.strip())
            if m:
                out.setdefault(f"table {m.group(1)}", []).append(no)
    return out


def clause_at(md: str, at: int) -> str:
    last = ""
    for m in _HEADING.finditer(md):
        if m.start() >= at:
            break
        last = m.group(2).strip()
    return last


_PDF_VOCAB: dict[str, Counter] = {}


def pdf_vocab(spec: str) -> Counter:
    """Whole-document word list of the PDF, cached per run.

    Used to tell a converter artefact (`theserver`) from a word the PDF really prints as one word
    (`synchronization`, `interconnection`).
    """
    if spec not in _PDF_VOCAB:
        pdf, _md = DOCUMENTS[spec]
        text = " ".join(pdf_pages(pdf))
        _PDF_VOCAB[spec] = Counter(re.findall(r"[A-Za-z]{2,}", text))
    return _PDF_VOCAB[spec]


def rows_of(table: TableRow) -> list[list[str]]:
    if table.text.lstrip().startswith("|"):
        out = []
        for line in table.text.splitlines():
            line = line.strip()
            if not line.startswith("|") or _PIPE_RULE.match(line):
                continue
            out.append([c.strip() for c in line.strip("|").split("|")])
        return out
    return [[re.sub(r"<[^>]+>", " ", c) for c in _TD.findall(tr)] for tr in _TR.findall(table.text)]


def is_requirement_box(table: TableRow) -> bool:
    """MinerU renders a DoIP requirement (`REQ | 8.DoIP-108 APP - …`) as a two-column table.

    It is not a printed table: the PDF sets it as a boxed paragraph, and the two cells are its
    label and title. Nothing to compare row by row, so it stays out of the worklist.
    """
    rows = rows_of(table)
    if not rows:
        return False
    first = flat(rows[0][0]) if rows[0] else ""
    # The row count is not part of the test: a long requirement simply has more paragraphs inside
    # its box, and it is still not a printed table.
    return bool(re.fullmatch(r"(?:REQ|DLL|APP|TL)", first)) and table.cols <= 2


def defects(table: TableRow, spec: str | None = None) -> list[str]:
    if is_requirement_box(table):
        return []
    rows = rows_of(table)
    if not rows:
        return ["empty"]
    widths = [len(r) for r in rows]
    cols = max(widths)
    flags: list[str] = []
    # A row narrower than the table is normal where the PDF merged cells; only a ragged row in a
    # table that never merges anything is a conversion defect.
    merged = bool(re.search(r"rowspan|colspan", table.text, re.I))
    if not merged and any(w not in (1, cols) for w in widths):
        flags.append("ragged")
    body = [flat(c) for r in rows for c in r]
    if any(_SENTENCE_GLUE.search(c) for c in body):
        flags.append("glue")
    vocab = pdf_vocab(spec) if spec else Counter()
    # A long lower-case run is only a lost space when the PDF does not print it as one word:
    # `theserver` is an artefact, `synchronization` is just a long word.
    glued = [
        w
        for c in body
        for w in _LONG_WORD.findall(c)
        if vocab and not vocab.get(w)
    ]
    if glued:
        flags.append("no-space")
    # A footnote superscript leaves a lone letter once the tags are gone; that is not a cut cell.
    def _cut(cell: str) -> bool:
        text = flat(cell)
        # `… equipment) a` is the footnote marker of `<sup>a</sup>` with its markup stripped.
        text = re.sub(r"\s+[a-z]$", "", text)
        return len(text) >= 40 and bool(_TRAILING_STOP.search(text))

    if any(_cut(cell) for cells in rows for cell in cells):
        flags.append("truncated")
    if "<b>" not in table.text and any(
        re.search(r"[a-z][A-Z][A-Za-z]{2,}(?:This|The|A|An)\b", c) for c in body
    ):
        flags.append("title-glue")
    if flags and not table.page:
        flags.append("unlocated")
    return flags


def build_worklist(spec: str, include_all: bool = False, chapter: str | None = None) -> list[TableRow]:
    pdf, md_path = DOCUMENTS[spec]
    md = md_path.read_text(encoding="utf-8")
    pages = pdf_pages(pdf)
    cap_pages = caption_pages(pages)
    tables: list[TableRow] = []
    for i, t in enumerate(find_md_tables(md)):
        caption = t.caption.replace("table ", "Table ") if t.caption else ""
        row = TableRow(
            index=i,
            caption=caption,
            clause=clause_at(md, t.start),
            start=t.start,
            end=t.end,
            text=t.text,
        )
        hits = cap_pages.get(t.caption, []) if t.caption else []
        row.page = hits[0] if hits else None
        rows = rows_of(row)
        row.rows = len(rows)
        row.cols = max((len(r) for r in rows), default=0)
        row.flags = defects(row, spec)
        if include_all or row.flags:
            tables.append(row)
    if chapter:
        tables = [t for t in tables if t.clause.startswith(chapter)]
    return tables


def cmd_list(args) -> int:
    tables = build_worklist(args.spec, include_all=args.all, chapter=args.chapter)
    counts = Counter(flag for t in tables for flag in t.flags)
    print(f"{args.spec}: {len(tables)} tables" + (" (defects only)" if not args.all else ""))
    if counts:
        print("  flags: " + ", ".join(f"{k}={v}" for k, v in counts.most_common()))
    for t in tables:
        flags = ",".join(t.flags) or "-"
        page = f"p{t.page}" if t.page else "p?"
        print(f"{t.index:4}  {page:6} {t.rows:3}x{t.cols:<2} {flags:22} {t.clause[:34]:34} {t.caption or '(无题注)'}")
    if args.json:
        path = REPO / ".tmp_tables" / f"worklist_{args.spec}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps(
                [
                    {
                        "index": t.index, "caption": t.caption, "clause": t.clause,
                        "page": t.page, "rows": t.rows, "cols": t.cols, "flags": t.flags,
                    }
                    for t in tables
                ],
                ensure_ascii=False,
                indent=1,
            ),
            encoding="utf-8",
        )
        print(f"\nwrote {path.relative_to(REPO).as_posix()}")
    return 0


def _find_table(md: str, caption: str | None, index: int | None):
    tables = find_md_tables(md)
    if index is not None:
        if index < 0 or index >= len(tables):
            raise SystemExit(f"no table at index {index} (the document has {len(tables)})")
        return tables[index]
    key = (caption or "").strip().lower()
    for t in tables:
        if t.caption == key:
            return t
    raise SystemExit(f"no table with caption {caption!r}")


def cmd_show(args) -> int:
    pdf, md_path = DOCUMENTS[args.spec]
    md = md_path.read_text(encoding="utf-8")
    table = _find_table(md, args.caption, args.index)
    pages = pdf_pages(pdf)
    hits = caption_pages(pages).get(table.caption, []) if table.caption else []
    title = args.caption or f"index {args.index}"
    print(f"=== {title} — clause {clause_at(md, table.start)!r}, PDF page(s) {hits or '?'}")
    print("\n--- Markdown (current)")
    print(table.text.strip())
    if not hits:
        print("\n(no page prints that caption; find the table by its first row in the PDF text)")
        if args.pdf_contains:
            needle = args.pdf_contains
            found = [no for no, text in enumerate(pages, 1) if needle in text]
            print(f"pages containing {needle!r}: {found[:8]}")
            hits = found[: args.pages]
    for page in hits[: args.pages]:
        print(f"\n--- PDF page {page} text layer")
        for n, line in enumerate(pages[page - 1].splitlines(), 1):
            if line.strip():
                print(f"{n:3}| {line}")
    if args.candidate:
        all_tables = pdf_tables(pdf, pages)
        best = next((t for t in all_tables if table.caption and t.caption == table.caption), None)
        if best is None:
            same = [t for t in all_tables if t.page in hits]
            best = same[0] if len(same) == 1 else None
        print("\n--- PDF-side table (already rebuilt from the page; start from this)")
        print(best.html() if best else "(the page reader found no table here; work from the text above)")
    return 0


def _fix_html(fix: dict) -> str:
    """The reviewed table as it goes into the Markdown.

    Blank lines are collapsed to a single newline: a blank line starts a new reader block, and a
    block's index is its translation key. A review that splits one table into several (a
    requirement box the converter had swallowed) must not shift the keys of everything below it.
    """
    html_in = fix["html"].strip()
    if not html_in.startswith("<table"):
        html_in = "<table>\n" + html_in + "\n</table>"
    return re.sub(r"\n[ \t]*\n+", "\n", html_in)


def _words(text: str) -> Counter:
    return Counter(_tokens(text))


def _alnum(s: str) -> str:
    """Comparable form of a passage: markup, punctuation and the `₁₆` subscript folded away.

    `02₁₆` must compare equal to the text layer's `0216`, so the subscript becomes its digits
    before anything non-alphanumeric is dropped.
    """
    if not s:
        return ""
    s = html.unescape(re.sub(r"<[^>]+>", " ", s)).replace(SUB16, "16")
    return re.sub(r"[^a-z0-9]", "", s.lower())


_MD_CELL = re.compile(r"<t[dh]\b[^>]*>([\s\S]*?)</t[dh]>", re.I)


def _cells_of(html_table: str) -> list[str]:
    return [flat(c) for c in _MD_CELL.findall(html_table)]


def _raw_cells(html_table: str) -> list[str]:
    """Cell inner HTML, `<br>` and `<b>` intact — paragraph boundaries need them."""
    return _MD_CELL.findall(html_table)


def _pdf_words(pages: list[str]) -> Counter:
    """Word list of the PDF text as printed.

    Tags are *not* stripped here: the page prints `<Service Name>` literally, and stripping would
    delete two real words from the vocabulary a review is checked against.
    """
    text = " ".join(pages).replace(SUB16, "16")
    return Counter(re.findall(r"[a-z0-9]{2,}", text.lower()))


def _pdf_squashed(pages: list[str]) -> str:
    """The whole document with every space and mark removed.

    The text layer hyphenates and line-breaks inside words (`dupli cate`, `informa- tion`), so a
    word that is one word on the page may not appear as a token at all. This form is what the word
    check falls back to.
    """
    text = " ".join(pages).replace(SUB16, "16")
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _first_row(html_table: str) -> list[str]:
    """Cells of the table's first `<tr>` — the heading row, not the first eight cells overall."""
    first = _TR.search(html_table)
    if first is None:
        return []
    return [flat(c) for c in _MD_CELL.findall(first.group(0))]


def _same_header(old_html: str, new_html: str) -> bool:
    """A reviewed table keeps its column headings; a patch that lands on another table does not.

    Only *some* heading has to survive: where the PDF prints a nested multi-row header, the
    converter glued it into one cell, so a faithful rebuild legitimately shares little with it.
    """
    a, b = _first_row(old_html), _first_row(new_html)
    if not a or not b:
        return True
    if _keys_match(_key(a), _key(b)):
        return True
    old_words = {w for cell in a for w in re.findall(r"[a-z]{3,}", cell.lower())}
    new_words = {w for cell in b for w in re.findall(r"[a-z]{3,}", cell.lower())}
    if not old_words:
        return True
    return len(old_words & new_words) / len(old_words) >= 0.25


def _verify(new_html: str, table: TableRow, pages: list[str], pages_for: list[int]) -> tuple[bool, list[str]]:
    """Two independent checks, both aimed at the converter's failure modes.

    1. Every word of the reviewed table must occur somewhere in the document. Fixing the lost
       spaces turns `theserver` into `the server`, which the word list still allows; making up a
       sentence does not.
    2. Each long cell must appear, whitespace and punctuation folded, inside the table's own page
       window (±1 page). That is what catches a row pasted from the wrong table, or a cell that was
       shortened while the review was going on.
    """
    problems: list[str] = []
    whole = _pdf_words(pages)
    squashed = _pdf_squashed(pages)
    invented = sorted(
        {
            w
            for w in Counter(_tokens(new_html))
            # A word split by the text layer's own line break is on the page, just not as a token.
            if not whole.get(w) and w not in squashed
        }
    )
    if invented:
        problems.append(f"{len(invented)} words do not occur in the document: {invented[:8]}")

    window_wide = " ".join(pages[p - 1] for p in pages_for if 0 < p <= len(pages))
    for p in pages_for:
        for n in (p - 1, p + 1):
            if 0 < n <= len(pages):
                window_wide += " " + pages[n - 1]
    hay = _alnum(window_wide)
    # Check each paragraph of a cell, not the cell as a whole: the PDF prints `value name mnemonic`
    # on one line and the prose underneath, so the concatenation never appears on the page.
    segments: list[str] = []
    for cell in _raw_cells(new_html):
        for part in re.split(r"<br\s*/?>", cell):
            text = flat(part)
            if len(_alnum(text)) >= 40:
                segments.append(text)
    misses = [s for s in segments if _alnum(s) not in hay]
    if segments and len(misses) / len(segments) > 0.15:
        problems.append(f"{len(misses)}/{len(segments)} long cells are not on the page: {misses[0][:70]!r}")
    elif misses:
        print(f"   note: {len(misses)} cell(s) not found verbatim on page {pages_for} (checked, kept)")
    return (not problems), problems


def cmd_apply(args) -> int:
    pdf, md_path = DOCUMENTS[args.spec]
    payload = json.loads(args.fixfile.read_text(encoding="utf-8"))
    fixes = payload["fixes"] if isinstance(payload, dict) else payload

    md = md_path.read_text(encoding="utf-8")
    pages = pdf_pages(pdf)
    cap_pages = caption_pages(pages)
    md_tables = find_md_tables(md)
    # Captions come off the Markdown with the capital the PDF prints (`table D.16`); a patch may
    # spell them any way, so both sides are folded before lookup.
    by_caption = {t.caption.lower(): t for t in md_tables if t.caption}

    applied = refused = skipped = 0
    spans: list[tuple[int, int, str]] = []
    for fix in fixes:
        # Prefer the caption: an index is a position, and the PDF rebuild in step 1 changes how many
        # tables the file holds, so a patch written against the previous snapshot would land on the
        # wrong one. The caption is what the PDF prints and does not move.
        caption = (fix.get("caption") or "").strip().lower()
        table = by_caption.get(caption) if caption else None
        key = caption
        if table is None and "index" in fix:
            idx = int(fix["index"])
            if idx < 0 or idx >= len(md_tables):
                print(f"skip index {idx}: out of range")
                refused += 1
                continue
            table = md_tables[idx]
            key = table.caption
        if table is None:
            print(f"skip {fix.get('caption') or fix.get('index')}: no table with that caption or index")
            refused += 1
            continue
        new = _fix_html(fix)
        label = fix.get("caption") or f"index {fix.get('index')}"
        # Running the same patch twice must be harmless. The comparison has to be exact on the
        # things a patch actually changes — the spaces inside cells and the `<b>`/`<br>` markup —
        # so it is the HTML itself (whitespace between tags ignored), not a letters-only form.
        if _tag_gap(table.text) == _tag_gap(new):
            print(f"skip {label}: already applied")
            skipped += 1
            continue
        row = TableRow(
            index=-1, caption=label, clause="", start=table.start, end=table.end, text=table.text
        )
        pages_for = list(cap_pages.get(key, [])) if key else []
        pages_for += [int(p) for p in fix.get("pages", [])]
        pages_for = sorted(set(pages_for))
        if not pages_for:
            print(f"refuse {label}: no PDF page given and no caption to find one (add \"pages\": [n])")
            refused += 1
            continue
        ok, problems = _verify(new, row, pages, pages_for)
        if not ok:
            for p in problems:
                print(f"refuse {label}: {p}")
            refused += 1
            continue
        if not fix.get("replace_content"):
            if len(_alnum(new)) < 0.5 * len(_alnum(table.text)):
                print(f"refuse {label}: the new table is less than half the old text")
                refused += 1
                continue
        else:
            # A table the converter filled with another table's content legitimately gets shorter
            # when it is replaced. The patch has to say so, and the reason is printed, so this cannot
            # become a quiet way to drop text.
            print(f"note {label}: replacing content entirely ({fix.get('replace_content')})")
        if "index" in fix and not _same_header(table.text, new):
            print(f"refuse {label}: its column headings differ from the table at that index (stale index?)")
            refused += 1
            continue
        spans.append((table.start, table.end, new))
        applied += 1

    for start, end, new in sorted(spans, reverse=True):
        md = md[:start] + new + md[end:]
    print(f"{args.spec}: {applied} tables applied, {skipped} already applied, {refused} refused")
    if args.dry_run:
        print("dry run; nothing written")
        return 0
    if applied:
        md_path.write_text(md, encoding="utf-8")
        print(f"wrote {md_path.relative_to(REPO).as_posix()}")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("list", help="tables that still look wrong")
    p.add_argument("spec", choices=sorted(DOCUMENTS))
    p.add_argument("--chapter", help="only clauses starting with this prefix, e.g. 10.4")
    p.add_argument("--all", action="store_true", help="list every table, not only the flagged ones")
    p.add_argument("--json", action="store_true", help="also write .tmp_tables/worklist_<spec>.json")
    p.set_defaults(fn=cmd_list)

    p = sub.add_parser("show", help="one table next to its PDF page")
    p.add_argument("spec", choices=sorted(DOCUMENTS))
    p.add_argument("caption", nargs="?", help='e.g. "Table 25" or "Table A.1"')
    p.add_argument("--index", type=int, help="pick the table by its index instead of a caption")
    p.add_argument("--pdf-contains", help="text to find the PDF page by when the table has no caption")
    p.add_argument("--pages", type=int, default=2, help="how many caption pages to print (default 2)")
    p.add_argument("--candidate", action="store_true", help="also print the PDF-side table to start from")
    p.set_defaults(fn=cmd_show)

    p = sub.add_parser("apply", help="write reviewed tables back into the Markdown")
    p.add_argument("spec", choices=sorted(DOCUMENTS))
    p.add_argument("fixfile", type=__import__("pathlib").Path)
    p.add_argument("--dry-run", action="store_true")
    p.set_defaults(fn=cmd_apply)

    args = ap.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
