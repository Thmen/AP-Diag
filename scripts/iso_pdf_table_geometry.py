"""Read a PDF table's cells from its ruling lines, for pages the text layer does not lay out by row.

`iso_pdf_tables.parse_pages` reads the text layer, where a definition table prints one logical row
per line (`0016 ISOSAEReserved M ISOSAERESRVD`). The DoIP document does not: it wraps each cell, so
the text layer runs down one column at a time and the rows cannot be recovered from line order.
Where the PDF draws a grid, the cells can instead be read from the ruling lines.

pdfplumber reports a `rowspan` cell once, with the height of the rows it covers, so grouping cells
by their top edge yields exactly the PDF's logical rows — a spanned cell's text lands in the row
where it starts, and no half-rows are emitted.

`read_tables()` returns the same `iso_pdf_tables.PdfTable` shape as the text-layer parser, so
alignment and substitution do not care which reader produced a table.
"""

from __future__ import annotations

import html as _html
import re
from collections.abc import Iterable

SUB16 = "\u2081\u2086"

# Loose enough for the thin double rules ISO draws, tight enough not to join separate tables.
SETTINGS = {
    "vertical_strategy": "lines",
    "horizontal_strategy": "lines",
    "snap_tolerance": 2,
    "join_tolerance": 2,
    "intersection_tolerance": 5,
    "edge_min_length": 10,
}

# Tables the PDF sets without rules: the text alignment still separates the columns.
LAX = {
    "vertical_strategy": "text",
    "horizontal_strategy": "text",
    "snap_tolerance": 4,
    "join_tolerance": 4,
    "intersection_tolerance": 6,
    "edge_min_length": 10,
}

_HEX = re.compile(r"^[0-9A-F]{2,8}$")
_LINE_TOL = 2.2
_TOP_TOL = 3.0
_HEADER_WORDS = re.compile(
    r"mnemonic|description|parameter ?name|byte value|payload type name|required action|support", re.I
)


def _is_bold(word: dict) -> bool:
    return "bold" in (word.get("fontname") or "").lower()


def _lines_of(words: list[dict]) -> list[list[dict]]:
    lines: list[list[dict]] = []
    for word in sorted(words, key=lambda w: (round(w["bottom"], 1), w["x0"])):
        if lines and abs(word["bottom"] - lines[-1][0]["bottom"]) <= _LINE_TOL:
            lines[-1].append(word)
        else:
            lines.append([word])
    for line in lines:
        line.sort(key=lambda w: w["x0"])
    return lines


def _fold_hex(words: list[dict]) -> list[tuple[str, bool]]:
    """`00` beside a raised `16` is the hex spelling `00₁₆`; the base can be extracted either side."""
    tokens = [(w["text"], _is_bold(w)) for w in words]
    fixed: list[tuple[str, bool]] = []
    i = 0
    while i < len(tokens):
        text, bold = tokens[i]
        if (
            text == "16"
            and i + 1 < len(tokens)
            and _HEX.fullmatch(tokens[i + 1][0])
            and not tokens[i + 1][0].endswith(SUB16)
        ):
            fixed.append((tokens[i + 1][0] + SUB16, tokens[i + 1][1]))
            i += 2
            continue
        if text == "16" and fixed and _HEX.fullmatch(fixed[-1][0]) and not fixed[-1][0].endswith(SUB16):
            fixed[-1] = (fixed[-1][0] + SUB16, fixed[-1][1])
            i += 1
            continue
        fixed.append((text, bold))
        i += 1
    return fixed


def _render_cell(words: list[dict]) -> str:
    parts: list[tuple[str, bool]] = []
    for line in _lines_of(words):
        tokens = _fold_hex(line)
        text = " ".join(t for t, _b in tokens).strip()
        if text:
            parts.append((text, all(b for _t, b in tokens)))
    if not parts:
        return ""
    lead = 0
    while lead < len(parts) - 1 and parts[lead][1]:
        lead += 1
    if lead:
        title = _html.escape(" ".join(t for t, _ in parts[:lead]), quote=False)
        body = _html.escape(" ".join(t for t, _ in parts[lead:]), quote=False)
        return f"<b>{title}</b><br>{body}" if body else f"<b>{title}</b>"
    return _html.escape(" ".join(t for t, _ in parts), quote=False)


def _words_in(words: list[dict], bbox, pad: float = 1.0) -> list[dict]:
    x0, top, x1, bottom = bbox
    return [
        w
        for w in words
        if x0 - pad <= (w["x0"] + w["x1"]) / 2 <= x1 + pad
        and top - pad <= (w["top"] + w["bottom"]) / 2 <= bottom + pad
    ]


def _is_header_row(cells: list[str]) -> bool:
    flat = " ".join(cells)
    return bool(_HEADER_WORDS.search(flat)) and not re.search(r"\d{2}\s*16", flat)


def _column_edges(table) -> list[float]:
    """Left edge of every grid column, left to right."""
    xs = sorted({round(b[0], 1) for b in table.cells if b})
    edges: list[float] = []
    for x in xs:
        if not edges or x - edges[-1] > _TOP_TOL:
            edges.append(x)
    return edges


def _logical_rows(table, words: list[dict]) -> list[list[str]]:
    """Rebuild the PDF's logical rows from the drawn grid.

    pdfplumber reports one entry per drawn cell, with `None` where a `rowspan` continues. A wrapped
    description often gets its own drawn row *inside* the same logical row — only the description
    column is split there — and grouping by top edge would push its second half into the next item's
    row. A drawn row is therefore a continuation when it sits vertically inside the first-column
    cell that is already open; otherwise it starts a new logical row.
    """
    rows: list[dict] = []
    for drawn in table.rows:
        cells: list[tuple[int, tuple, str]] = []
        for col, bbox in enumerate(drawn.cells):
            if bbox is None:
                continue
            text = _render_cell(_words_in(words, bbox))
            if text:
                cells.append((col, bbox, text))
        if not cells:
            continue
        top = min(bbox[1] for _c, bbox, _t in cells)
        if not rows:
            rows.append({"cells": {}, "top": top, "first_bottom": None})
        else:
            open_row = rows[-1]
            inside = (
                open_row["first_bottom"] is not None
                and top >= open_row["top"] - 1
                and all(bbox[3] <= open_row["first_bottom"] + 1 for _c, bbox, _t in cells)
            )
            if not inside:
                rows.append({"cells": {}, "top": top, "first_bottom": None})
        row = rows[-1]
        for col, bbox, text in cells:
            row["cells"].setdefault(col, []).append(text)
            if col == 0 and row["first_bottom"] is None:
                row["first_bottom"] = bbox[3]
    width = max((max(r["cells"]) for r in rows if r["cells"]), default=-1) + 1
    return [
        [" ".join(r["cells"].get(col, [])) for col in range(width)]
        for r in rows
    ]


def read_tables(pdf_path, pages: Iterable[int] | None = None) -> list:
    """Tables on the given 1-based PDF pages, read from ruling lines.

    Returns `iso_pdf_tables.PdfTable` objects (imported lazily: that module imports this one).
    Each table carries the caption printed above it, so alignment can use the caption as anchor.
    """
    import pdfplumber

    from iso_pdf_tables import PdfTable, _CAPTION_KEY

    out: list[PdfTable] = []
    wanted = set(pages) if pages is not None else None
    with pdfplumber.open(str(pdf_path)) as doc:
        for page_no, page in enumerate(doc.pages, 1):
            if wanted is not None and page_no not in wanted:
                continue
            words = page.extract_words(extra_attrs=["fontname"], keep_blank_chars=False)
            if not words:
                continue
            for order, table in enumerate(page.find_tables(SETTINGS)):
                data = _logical_rows(table, words)
                if len(data) < 2:
                    continue
                head_at = next((i for i, row in enumerate(data[:3]) if _is_header_row(row)), None)
                if head_at is None:
                    continue
                columns = data[head_at]
                rows: list[list[str]] = []
                for row in data[head_at + 1 :]:
                    if _is_header_row(row):
                        continue  # the header the PDF reprints where the table continues
                    if any(c.strip() for c in row):
                        rows.append(row)
                if not rows or not any(c.strip() for c in columns):
                    continue
                result = PdfTable(page_no, "geometry", columns, rows, closed=True, index=order)
                result.caption = _caption_above_table(page, table.bbox)
                out.append(result)
    return out


def _caption_above_table(page, bbox) -> str:
    """`table 25` for the caption printed above the table's top rule."""
    from iso_pdf_tables import _CAPTION_KEY

    top = max(0.0, bbox[1])
    if top < 2:
        return ""
    try:
        above = page.crop((0, 0, page.width, top)).extract_text() or ""
    except Exception:
        return ""
    for line in reversed(above.splitlines()):
        m = _CAPTION_KEY.match(line.strip())
        if m:
            return f"table {m.group(1)}"
    return ""
