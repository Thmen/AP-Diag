"""Rebuild MinerU tables from the PDF text layer's own line breaks.

MinerU flattens a bordered table into one HTML line and, where a cell wraps, glues the next
row's title onto this row or drops the tail of the sentence. pypdf's layout extraction keeps
the reading order the page actually has: a definition row is

    0016 ISOSAEReserved M ISOSAERESRVD
      This value is reserved by this document.

and a message row is

    #1 DiagnosticSessionControl Request SID M 1016 DSC

This module turns those lines back into a table and substitutes it for the MinerU table when
the two are the same table (same column headings, and the Markdown cells' words are still
present). Tables the text layer does not lay out one-row-per-line are left as MinerU wrote them.

Usage:
  uv run --project scripts scripts/iso_pdf_tables.py                 # dry run, both ISO specs
  uv run --project scripts scripts/iso_pdf_tables.py --apply         # write <stem>.revised.md
"""

from __future__ import annotations

import argparse
import html
import re
from collections import Counter
from dataclasses import dataclass, field
from functools import lru_cache

from iso_markdown_clean import SUB16, fix_sentence_space, hexify

# A byte written `0016` or `00 16` in the text layer. `XX16` is the document's placeholder.
_HEX = r"(?:[0-9A-F]{2,8}|XX)\s*16"
_KEY = rf"{_HEX}(?:\s+to\s+{_HEX})?"
_MNEM = r"[A-Z][A-Z0-9_]{1,24}"
_CVT = r"[MUC](?:\d+)?"
_HEXVAL = rf"{_HEX}(?:\s+to\s+{_HEX})?"

_ENUM_ROW = re.compile(rf"^(?P<key>{_KEY})\s+(?P<rest>.+?)\s+(?P<mnem>{_MNEM})\s*$")
_MSG_CVT = re.compile(
    rf"^#(?P<byte>\d+)\s+(?P<desc>.+?)\s+(?P<cvt>{_CVT})\s+(?P<val>{_HEXVAL}|:)\s+(?P<mnem>{_MNEM}|:)\s*$"
)
_MSG_NOCVT = re.compile(
    rf"^#(?P<byte>\d+)\s+(?P<desc>.+?)\s+(?P<val>{_HEXVAL}|:)\s+(?P<mnem>{_MNEM}|:)\s*$"
)
_MSG_VALUE = re.compile(rf"^(?P<val>{_HEXVAL})\s+(?P<mnem>{_MNEM})\s*$")
_MSG_VALUE_CVT = re.compile(rf"^(?P<cvt>{_CVT})\s+(?P<val>{_HEXVAL})\s+(?P<mnem>{_MNEM})\s*$")
_MSG_OPEN = re.compile(r"^#(?P<byte>\d+)\s+(?P<desc>\S.*?)\s*$")
_HASH_ONLY = re.compile(r"^#(\d+)\s*$")
_COLON_ROW = re.compile(rf"^:\s+:\s+(?P<val>{_HEXVAL}|:)\s+(?P<mnem>{_MNEM}|:)\s*$")
_TRACE_ROW = re.compile(
    r"^(\d+[,.]\d+)\s+(\d+)\s+([0-9A-F]{3,8})\s+(.+?)\s+(\d{1,2})\s+"
    r"((?:[0-9A-F]{2}\s+){1,16}[0-9A-F]{2})\s+(\S.*)$"
)
_ELLIPSIS = re.compile(r"^[:.\u2026•\u00b7\s]+$")
_STOP = re.compile(
    r"^(?:Table\s+(?:[A-J]\.)?\d+\b|Figure\s+(?:[A-J]\.)?\d+\b|Annex\s+[A-J]\b|"
    r"\d+(?:\.\d+){1,6}\s+\S|Message direction\b|Message type\b)"
)
_CAPTION = re.compile(r"^Table\s+(?:[A-J]\.)?\d+\s+[—–-]")
_BAND = re.compile(r"^(Message direction|Message type)\s+(.+)$")

# Collapsed header line → (kind, column titles). Kind selects the row parser.
_HEADERS: dict[str, tuple[str, list[str]]] = {}


def _add_header(line: str, kind: str, columns: list[str]) -> None:
    _HEADERS[re.sub(r"\s+", " ", line).strip()] = (kind, columns)


def _message(line: str, columns: list[str]) -> None:
    _add_header(line, "message", columns)


def _enum(line: str, columns: list[str]) -> None:
    _add_header(line, "enum", columns)


_message(
    "A_Data byte Parameter Name Cvt Byte value Mnemonic",
    ["A_Data byte", "Parameter Name", "Cvt", "Byte value", "Mnemonic"],
)
_message(
    "A_Data byte Parameter Name Cvt Byte Value Mnemonic",
    ["A_Data byte", "Parameter Name", "Cvt", "Byte value", "Mnemonic"],
)
_message(
    "A_Data byte Parameter Name Byte value Mnemonic",
    ["A_Data byte", "Parameter Name", "Byte value", "Mnemonic"],
)
_message(
    "A_Data byte Description (all values are in hexadecimal) Byte value Mnemonic",
    ["A_Data byte", "Description (all values are in hexadecimal)", "Byte value", "Mnemonic"],
)
_message(
    "A_Data byte Description (all values are in hexadecimal) Byte Value Mnemonic",
    ["A_Data byte", "Description (all values are in hexadecimal)", "Byte value", "Mnemonic"],
)
_message(
    "A_Data Byte Description (all values are in hexadecimal) Byte Value Mnemonic",
    ["A_Data byte", "Description (all values are in hexadecimal)", "Byte value", "Mnemonic"],
)
_message(
    "A_Data Description (all values are in hexadecimal) Byte value Mnemonic",
    ["A_Data byte", "Description (all values are in hexadecimal)", "Byte value", "Mnemonic"],
)
_message(
    "A_PDU parameter Parameter Name Cvt Byte value Mnemonic",
    ["A_PDU parameter", "Parameter Name", "Cvt", "Byte value", "Mnemonic"],
)
_enum("NRC Description Mnemonic", ["NRC", "Description", "Mnemonic"])
_enum(
    "Byte value Negative Response Code (NRC) definition Mnemonic",
    ["Byte value", "Negative Response Code (NRC) definition", "Mnemonic"],
)
_enum("Byte value Description Cvt Mnemonic", ["Byte value", "Description", "Cvt", "Mnemonic"])
_enum("Byte value Description Cvt", ["Byte value", "Description", "Cvt"])
_enum("Bit 6-0 Description Cvt Mnemonic", ["Bit 6-0", "Description", "Cvt", "Mnemonic"])
_enum("Bits 6 to 0 Description Cvt Mnemonic", ["Bits 6 to 0", "Description", "Cvt", "Mnemonic"])
_enum("Bit Description Cvt Mnemonic", ["Bit", "Description", "Cvt", "Mnemonic"])
_enum("Bit value Description Cvt Mnemonic", ["Bit value", "Description", "Cvt", "Mnemonic"])
_enum(
    "High Nibble Description of Data Type Cvt Mnemonic",
    ["High Nibble", "Description of Data Type", "Cvt", "Mnemonic"],
)

_TRACE_COLUMNS = [
    "Relative time",
    "Ch.#",
    "CAN ID",
    "Client request/Server response",
    "DLC",
    "PCI and frame data bytes",
    "Comments",
]


def _collapse(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _header_of(line: str) -> tuple[str, list[str]] | None:
    return _HEADERS.get(_collapse(line))


def _tighten(s: str) -> str:
    """`00 16` and `00₁₆` both become the spelling hexify turns into `00₁₆`."""
    s = s.replace(SUB16, "16")
    return re.sub(r"\b([0-9A-F]{2,8}|XX)\s+16\b", r"\1" + "16", s)


def _plain(s: str) -> str:
    return fix_sentence_space(hexify(_tighten(s)))


def _esc(s: str) -> str:
    return html.escape(_plain(s), quote=False)


def _paragraphs(lines: list[str]) -> list[str]:
    """Join wrapped lines; a new sentence after a full stop starts its own paragraph."""
    out: list[str] = []
    buf = ""
    for ln in lines:
        ln = _collapse(ln)
        if not ln:
            continue
        if buf and buf[-1] in ".:;" and ln[0].isupper() and not ln.startswith(("M ", "U ", "C ")):
            out.append(buf)
            buf = ln
        else:
            buf = f"{buf} {ln}".strip() if buf else ln
    if buf:
        out.append(buf)
    return out


def _name_cell(name: str, body: list[str]) -> str:
    title = _esc(name)
    parts = [_esc(p) for p in _paragraphs(body)]
    if not title:
        return "<br>".join(parts)
    if not parts:
        return f"<b>{title}</b>"
    return f"<b>{title}</b><br>" + "<br>".join(parts)


@dataclass
class PdfTable:
    page: int
    kind: str
    columns: list[str]
    rows: list[list[str]] = field(default_factory=list)  # HTML cells, header excluded
    preamble: list[str] = field(default_factory=list)
    bands: list[tuple[str, str]] = field(default_factory=list)
    continued: bool = False
    closed: bool = True
    index: int = 0
    caption: str = ""  # "table 25" — the PDF caption line above the table, if one is on this page
    _text: str | None = field(default=None, repr=False, compare=False)

    @property
    def key(self) -> str:
        return _key(self.columns)

    def text(self) -> str:
        """Comparable form of the whole table, built once: alignment scores this repeatedly."""
        if self._text is None:
            bits = [" ".join(self.columns)]
            bits += [f"{a} {b}" for a, b in self.bands]
            bits += [" ".join(re.sub(r"<[^>]+>", " ", c) for c in row) for row in self.rows]
            bits += self.preamble
            self._text = "\n".join(bits)
        return self._text

    def html(self) -> str:
        span = len(self.columns)
        lines = ["<table>"]
        for label, value in self.bands:
            # The band sits above the column header and names the whole message, not one column.
            left = 2 if span >= 4 else 1
            lines.append(
                f"<tr><td colspan=\"{left}\">{_esc(label)}</td>"
                f"<td colspan=\"{span - left}\">{_esc(value)}</td></tr>"
            )
        lines.append("<tr>" + "".join(f"<td>{_esc(c)}</td>" for c in self.columns) + "</tr>")
        for row in self.rows:
            cells = row + [""] * (span - len(row))
            lines.append("<tr>" + "".join(f"<td>{c}</td>" for c in cells[:span]) + "</tr>")
        lines.append("</table>")
        return "\n".join(lines)


def _key(cells: list[str]) -> str:
    """Comparable header: markup and case do not matter (`<b>Support</b>` is `support`)."""
    return re.sub(r"[^a-z0-9]", "", re.sub(r"<[^>]+>", " ", " ".join(cells)).lower())


def _row_soon(lines: list[str], i: int) -> bool:
    """True when another data row of *this* table follows, before the next caption or heading."""
    for line in lines[i : i + 16]:
        s = line.strip()
        if not s:
            continue
        if _header_of(s) or _CAPTION.match(s) or _STOP.match(s):
            return False
        if _ENUM_ROW.match(s) or _MSG_CVT.match(s) or _MSG_NOCVT.match(s) or _HASH_ONLY.match(s):
            return True
    return False


def _boundary(s: str, lines: list[str], i: int) -> bool:
    """A line that ends the table. An EXAMPLE inside a cell is followed by the next value row."""
    if not s:
        return False
    if _header_of(s) or _STOP.match(s):
        return True
    if s.startswith(("NOTE", "EXAMPLE")):
        return not _row_soon(lines, i + 1)
    return False


def _bands_before(lines: list[str], at: int) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    seen = 0
    j = at - 1
    while j >= 0 and seen < 4:
        s = lines[j].strip()
        j -= 1
        if not s:
            continue
        seen += 1
        m = _BAND.match(s)
        if not m:
            break
        found.append((m.group(1), m.group(2)))
    return list(reversed(found))


def _continuation(lines: list[str], at: int) -> bool:
    """A header with nothing but a message band above it is the previous page's table, repeated."""
    for line in lines[:at]:
        s = line.strip()
        if s and not _BAND.match(s):
            return False
    return True


def _parse_enum(lines: list[str], i: int, columns: list[str]) -> tuple[list[str], list[list[str]], int]:
    has_cvt = any(c.lower() == "cvt" for c in columns)
    preamble: list[str] = []
    rows: list[list[str]] = []
    cur_key = cur_name = cur_cvt = cur_mnem = ""
    cur_body: list[str] = []

    def flush() -> None:
        nonlocal cur_key
        if not cur_key:
            return
        desc = _name_cell(cur_name, cur_body)
        if has_cvt:
            rows.append([_esc(cur_key), desc, _esc(cur_cvt), _esc(cur_mnem)])
        else:
            rows.append([_esc(cur_key), desc, _esc(cur_mnem)])
        cur_key = ""

    while i < len(lines):
        s = lines[i].strip()
        if not s:
            i += 1
            continue
        if _boundary(s, lines, i):
            break
        m = _ENUM_ROW.match(s)
        if m:
            flush()
            cur_key = m.group("key")
            rest = m.group("rest").strip()
            cur_cvt = ""
            if has_cvt:
                peeled = re.fullmatch(rf"(?P<name>.+?)\s+(?P<cvt>{_CVT})", rest)
                if peeled:
                    rest = peeled.group("name")
                    cur_cvt = peeled.group("cvt")
            cur_name = rest
            cur_mnem = m.group("mnem")
            cur_body = []
            i += 1
            continue
        if cur_key:
            cur_body.append(s)
        else:
            preamble.append(s)
        i += 1
    flush()
    return preamble, rows, i


def _vertical_block(lines: list[str], i: int, has_cvt: bool) -> tuple[list[list[str]] | None, int]:
    """`#3` `#4` then one description, value and mnemonic each, read down the columns."""
    saved = i
    hashes: list[str] = []
    while i < len(lines) and _HASH_ONLY.match(lines[i].strip()):
        hashes.append("#" + _HASH_ONLY.match(lines[i].strip()).group(1))
        i += 1
    n = len(hashes)
    if n < 2:
        return None, i

    def take(pred) -> list[str] | None:
        nonlocal i
        got: list[str] = []
        while len(got) < n and i < len(lines):
            s = lines[i].strip()
            if not s:
                i += 1
                continue
            if not pred(s):
                return None
            got.append(s)
            i += 1
        return got if len(got) == n else None

    descs = take(lambda s: not _HASH_ONLY.match(s) and not _STOP.match(s) and not _header_of(s))
    if descs is None:
        return None, saved
    vals = take(lambda s: _MSG_VALUE.match(s) or re.fullmatch(_HEXVAL, s) is not None)
    if vals is None:
        return None, saved
    mems_or_cvt = take(lambda s: re.fullmatch(_MNEM, s) is not None or re.fullmatch(_CVT, s) is not None)
    if mems_or_cvt is None:
        return None, saved
    if has_cvt and all(re.fullmatch(_CVT, s) for s in mems_or_cvt):
        mems = take(lambda s: re.fullmatch(_MNEM, s) is not None)
        if mems is None:
            return None, saved
        cvts = mems_or_cvt
    else:
        cvts = [""] * n
        mems = mems_or_cvt
    rows = []
    for h, desc, cvt, val, mem in zip(hashes, descs, cvts, vals, mems):
        value = val if re.fullmatch(_HEXVAL, val) else (_MSG_VALUE.match(val).group("val") if _MSG_VALUE.match(val) else val)
        cells = [_esc(h), _esc(desc)]
        if has_cvt:
            cells.append(_esc(cvt))
        cells += [_esc(value), _esc(mem)]
        rows.append(cells)
    return rows, i


def _parse_message(lines: list[str], i: int, columns: list[str]) -> tuple[list[str], list[list[str]], int]:
    has_cvt = any(c.lower() == "cvt" for c in columns)
    row_re = _MSG_CVT if has_cvt else _MSG_NOCVT
    preamble: list[str] = []
    rows: list[list[str]] = []
    pending: dict | None = None

    def flush() -> None:
        nonlocal pending
        if not pending:
            return
        desc = _esc(" ".join(_paragraphs(pending["desc"])))
        cells = [_esc(pending["byte"]), desc]
        if has_cvt:
            cells.append(_esc(pending.get("cvt") or ""))
        cells += [_esc(pending.get("val") or ""), _esc(pending.get("mnem") or "")]
        rows.append(cells)
        pending = None

    while i < len(lines):
        s = lines[i].strip()
        if not s:
            i += 1
            continue
        if _boundary(s, lines, i):
            break
        full = row_re.match(s)
        if full:
            flush()
            pending = {
                "byte": "#" + full.group("byte"),
                "desc": [full.group("desc")],
                "cvt": full.groupdict().get("cvt") or "",
                "val": full.group("val"),
                "mnem": full.group("mnem"),
            }
            i += 1
            continue
        opened = _MSG_OPEN.match(s)
        if opened:
            # The byte value wrapped onto the following lines (`#2 … programmingSession,` / `0216 DS`).
            flush()
            pending = {"byte": "#" + opened.group("byte"), "desc": [opened.group("desc")], "cvt": "", "val": "", "mnem": ""}
            i += 1
            continue
        if _HASH_ONLY.match(s):
            flush()
            block, i = _vertical_block(lines, i, has_cvt)
            if block:
                rows.extend(block)
                continue
            break
        colon = _COLON_ROW.match(s)
        if colon:
            flush()
            cells = [_esc(":"), _esc(":")]
            if has_cvt:
                cells.append(_esc(":"))
            cells += [_esc(colon.group("val")), _esc(colon.group("mnem"))]
            rows.append(cells)
            i += 1
            continue
        valued = _MSG_VALUE_CVT.match(s) if has_cvt else None
        if pending is not None and not pending.get("val") and valued:
            pending["cvt"] = valued.group("cvt")
            pending["val"] = valued.group("val")
            pending["mnem"] = valued.group("mnem")
            i += 1
            continue
        value = _MSG_VALUE.match(s)
        if pending is not None and not pending.get("val") and value:
            pending["val"] = value.group("val")
            pending["mnem"] = value.group("mnem")
            i += 1
            continue
        if pending is not None:
            pending["desc"].append(s)
        else:
            preamble.append(s)
        i += 1
    flush()
    return preamble, rows, i


def _parse_traces(lines: list[str], page: int) -> list[PdfTable]:
    tables: list[PdfTable] = []
    i = 0
    while i < len(lines):
        if not _TRACE_ROW.match(lines[i].strip()):
            i += 1
            continue
        start = i
        rows: list[list[str]] = []
        while i < len(lines):
            s = lines[i].strip()
            m = _TRACE_ROW.match(s)
            if m:
                comment = m.group(7)
                if i + 1 < len(lines):
                    nxt = lines[i + 1].strip()
                    # `CDTCS message-` / `SF` — the comment's last token fell to the next line.
                    if nxt and len(nxt) <= 16 and not _TRACE_ROW.match(nxt) and not _ELLIPSIS.match(nxt) and not _STOP.match(nxt):
                        comment = f"{comment} {nxt}"
                        i += 1
                rows.append([_esc(m.group(k)) for k in range(1, 7)] + [_esc(comment)])
                i += 1
                continue
            if rows and _ELLIPSIS.match(s) and s.count(":") >= 3:
                rows.append([_esc(":")] * len(_TRACE_COLUMNS))
                i += 1
                continue
            break
        if len(rows) >= 3:
            tables.append(PdfTable(page, "trace", list(_TRACE_COLUMNS), rows, closed=True, index=start))
        elif i == start:
            i += 1
    return tables


def parse_document(pages: list[str], pdf_path=None, geometry: bool = False) -> list[PdfTable]:
    """All tables of a document, read from the PDF text layer.

    A definition table prints one row per line, and that is the only reading this build trusts: it
    is exact and it is what every rebuilt table has been verified against. `geometry=True` adds the
    ruling-line reader, which is a review aid only — where a table wraps one column across several
    drawn rows it can attach a description to the neighbouring row, so its output is never applied
    automatically.
    """
    found = parse_pages(pages)
    if pdf_path is None or not geometry:
        return found
    from iso_pdf_table_geometry import read_tables

    extra = [t for t in read_tables(pdf_path) if t.rows]
    seen = {(t.caption, t.page) for t in found if t.caption}
    for i, table in enumerate(extra):
        table.index = 10_000 + i
        if table.caption and (table.caption, table.page) in seen:
            continue
        found.append(table)
    found.sort(key=lambda t: (t.page, t.index))
    return found


def _caption_above(lines: list[str], at: int) -> str:
    """`table 25` for the nearest caption line above a header line, if it is still that table's."""
    for line in reversed(lines[max(0, at - 6) : at]):
        s = line.strip()
        if not s:
            continue
        m = _CAPTION_KEY.match(s)
        if m:
            return f"table {m.group(1)}"
        if _STOP.match(s) or _header_of(s):
            return ""
    return ""


_CAPTION_KEY = re.compile(r"^Table\s+((?:[A-J]\.)?\d+)\s+[—–-]")


def parse_pages(pages: list[str]) -> list[PdfTable]:
    """Every table the text layer lays out as one logical row per line, in reading order."""
    found: list[PdfTable] = []
    for page_no, page in enumerate(pages, 1):
        lines = page.splitlines()
        first_header = True
        i = 0
        while i < len(lines):
            spec = _header_of(lines[i])
            if spec is None:
                i += 1
                continue
            kind, columns = spec
            continued = first_header and _continuation(lines, i)
            first_header = False
            at = i
            caption = _caption_above(lines, i)
            bands = _bands_before(lines, i)
            i += 1
            if kind == "message":
                preamble, rows, i = _parse_message(lines, i, columns)
            else:
                preamble, rows, i = _parse_enum(lines, i, columns)
            # Anything left on the page means this table ended; running off the page may continue.
            closed = i < len(lines)
            if rows or preamble:
                table = PdfTable(page_no, kind, columns, rows, preamble, bands, continued, closed, at)
                table.caption = caption
                found.append(table)
        for trace in _parse_traces(lines, page_no):
            found.append(trace)
    found.sort(key=lambda t: (t.page, t.index))
    return _merge_continuations(found)


def _merge_continuations(tables: list[PdfTable]) -> list[PdfTable]:
    merged: list[PdfTable] = []
    for table in tables:
        prev = merged[-1] if merged else None
        if (
            prev
            and table.continued
            and not prev.closed
            and table.key == prev.key
            and table.page == prev.page + 1
        ):
            if table.preamble and prev.rows:
                # The repeated column header is not part of the cell; the prose under it is.
                prev.rows[-1][1] = _append_html(prev.rows[-1][1], table.preamble)
            prev.rows.extend(table.rows)
            prev.closed = table.closed
            prev.page = table.page
            continue
        merged.append(table)
    return merged


def _append_html(cell: str, lines: list[str]) -> str:
    extra = "<br>".join(_esc(p) for p in _paragraphs(lines))
    if not extra:
        return cell
    if cell.endswith("</b>") or not cell:
        return f"{cell}<br>{extra}" if cell else extra
    return f"{cell}<br>{extra}"


# --------------------------------------------------------------------------- matching MinerU tables


_HTML_TABLE = re.compile(r"<table\b[\s\S]*?</table>", re.I)
_PIPE_TABLE = re.compile(r"(?:^[ \t]*\|.+\|[ \t]*\n){2,}", re.M)
_PIPE_RULE = re.compile(r"^\|[\s:|-]+\|\s*$")
_TR = re.compile(r"<tr\b[\s\S]*?</tr>", re.I)
_TD = re.compile(r"<t[dh]\b[^>]*>([\s\S]*?)</t[dh]>", re.I)


@lru_cache(maxsize=4096)
def _counter_of(text: str) -> Counter:
    """Word frequency of one table's text, cached.

    Alignment scores every Markdown/PDF table pair that shares a header, and a large annex table
    runs to tens of thousands of characters; re-tokenising it for each pairing turns a linear pass
    into minutes of work.
    """
    return Counter(_tokens(text))


def _tokens(s: str) -> list[str]:
    """Word list for comparison: strip tags first, then unescape, so a table that prints
    `&lt;Service Name&gt;` keeps those words instead of losing them to a tag match."""
    s = s.replace(SUB16, "16")
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    return re.findall(r"[a-z0-9]{2,}", s.lower())


def _recall(md_text: str, pdf_text: str) -> float:
    have = _counter_of(md_text)
    want = _counter_of(pdf_text)
    total = sum(have.values())
    if not total:
        return 0.0
    return sum(min(have[w], want[w]) for w in have) / total


def _md_matrix(fragment: str) -> list[list[str]]:
    if fragment.lstrip().startswith("|") or "\n|" in fragment:
        rows = []
        for line in fragment.splitlines():
            stripped = line.strip()
            if not stripped.startswith("|") or _PIPE_RULE.match(stripped):
                continue
            rows.append([c.strip() for c in stripped.strip("|").split("|")])
        if rows:
            return rows
    rows = []
    for tr in _TR.findall(fragment):
        rows.append([re.sub(r"<[^>]+>", " ", c) for c in _TD.findall(tr)])
    return rows


def _md_header_key(fragment: str) -> str:
    rows = _md_matrix(fragment)
    for row in rows[:4]:
        key = _key(row)
        if any(w in key for w in ("mnemonic", "description", "parametername", "bytevalue")):
            return key
    return _key(rows[0]) if rows else ""


def _cell_key(text: str) -> str:
    text = re.sub(r"<[^>]+>", " ", text).replace("\u2081\u2086", "16")
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _first_col(fragment_or_rows, html_rows: list[list[str]] | None = None) -> list[str]:
    rows = html_rows if html_rows is not None else _md_matrix(fragment_or_rows)
    # Skip a message-direction band and the column header.
    out = []
    for row in rows:
        if not row:
            continue
        head = _key(row)
        if "messagedirection" in head or "messagetype" in head:
            continue
        if any(w in head for w in ("mnemonic", "description", "parametername", "bytevalue", "relativetime")):
            continue
        cell = _cell_key(row[0])
        if cell:
            out.append(cell)
    return out


def _pdf_first_col(table: PdfTable) -> list[str]:
    return [key for row in table.rows if row and (key := _cell_key(row[0]))]


# `0016`, `00160116` (MinerU glued two value cells) and `0516to3f16` are row keys, not prose.
_ROWKEY = re.compile(r"(?:(?:[0-9a-f]{2,8}16)+(?:to(?:[0-9a-f]{2,8}16)+)?|#\d+|[:])+$")


def _generic_keys(keys: list[str]) -> bool:
    """Value / `#1` cells repeat in every definition table, so they cannot identify one table."""
    if not keys:
        return True
    return all(_ROWKEY.fullmatch(k) for k in keys)


def _ordered_overlap(md_keys: list[str], pdf_keys: list[str]) -> float:
    if not md_keys:
        return 0.0
    i = hit = 0
    for key in md_keys:
        while i < len(pdf_keys) and pdf_keys[i] != key:
            i += 1
        if i < len(pdf_keys):
            hit += 1
            i += 1
    return hit / len(md_keys)


@dataclass
class MdTable:
    start: int
    end: int
    text: str
    caption: str = ""  # "table 25" — the caption line directly above, if there is one
    _key_cache: str | None = field(default=None, repr=False, compare=False)

    @property
    def key(self) -> str:
        # Alignment asks for this for every candidate pair; parsing the matrix each time costs more
        # than the scoring it feeds.
        if self._key_cache is None:
            self._key_cache = _md_header_key(self.text)
        return self._key_cache


_MD_CAPTION = re.compile(r"^Table\s+((?:[A-J]\.)?\d+)\s+[—–-]", re.M)


def _caption_before(md: str, start: int) -> str:
    """`table 25` when the nearest non-empty line above the table is its caption."""
    head = md[max(0, start - 400) : start]
    for line in reversed(head.splitlines()):
        line = line.strip()
        if not line:
            continue
        m = _MD_CAPTION.match(line)
        return f"table {m.group(1)}" if m else ""
    return ""


def find_md_tables(md: str) -> list[MdTable]:
    found = [MdTable(m.start(), m.end(), m.group(0)) for m in _HTML_TABLE.finditer(md)]
    found += [MdTable(m.start(), m.end(), m.group(0)) for m in _PIPE_TABLE.finditer(md)]
    found.sort(key=lambda t: t.start)
    # A pipe table never overlaps an HTML table; drop anything that does, HTML wins.
    kept: list[MdTable] = []
    last = -1
    for table in found:
        if table.start < last:
            continue
        table.caption = _caption_before(md, table.start)
        kept.append(table)
        last = table.end
    return kept


def _header_words(key: str) -> set[str]:
    return set(re.findall(r"[a-z]+", key))


def _keys_match(md_key: str, pdf_key: str) -> bool:
    """Headers agree when one names the same columns, allowing a trailing `Support condition`."""
    if not md_key or not pdf_key:
        return False
    if md_key == pdf_key or md_key.startswith(pdf_key) or pdf_key.startswith(md_key):
        return True
    a, b = _header_words(md_key), _header_words(pdf_key)
    if not a or not b:
        return False
    return len(a & b) / len(a | b) >= 0.75


def _acceptable(md: MdTable, pdf: PdfTable) -> bool:
    if not pdf.rows or not _keys_match(md.key, pdf.key):
        return False
    recall = _recall(md.text, pdf.text())
    md_tokens = _tokens(md.text)
    pdf_tokens = _tokens(pdf.text())
    if not md_tokens or len(pdf_tokens) < 0.55 * len(md_tokens):
        return False
    # A short MinerU fragment must not claim a much longer PDF table (the shared header
    # boilerplate would otherwise match the first table of that shape).
    if len(md_tokens) < 0.4 * len(pdf_tokens):
        return False
    md_keys = _first_col(md.text)
    if _generic_keys(md_keys):
        # Definition tables share `00₁₆` / `#1`, so the prose itself has to be the same table.
        return recall >= 0.75
    return recall >= 0.7 and _ordered_overlap(md_keys, _pdf_first_col(pdf)) >= 0.75


def _scan(md_tables: list[MdTable], pdf_tables: list[PdfTable], md_ids: list[int], pdf_ids: list[int], window: int) -> tuple[list[tuple[int, int]], list[int], set[int]]:
    """In-order pairing. PDF tables the window steps over are returned still unused."""
    pairs: list[tuple[int, int]] = []
    used: set[int] = set()
    cursor = 0
    missed: list[int] = []
    for mi in md_ids:
        found = None
        for k in range(cursor, min(cursor + window, len(pdf_ids))):
            j = pdf_ids[k]
            if _acceptable(md_tables[mi], pdf_tables[j]):
                found = k
                break
        if found is None:
            missed.append(mi)
            continue
        pairs.append((mi, pdf_ids[found]))
        used.add(pdf_ids[found])
        cursor = found + 1
    return pairs, missed, used


def align_tables(md_tables: list[MdTable], pdf_tables: list[PdfTable]) -> list[tuple[int, int]]:
    """Pair MinerU tables with PDF tables: by caption first, then a monotonic best alignment.

    The caption above a table (`Table 25 — …`) names it in both files, so it is the one anchor that
    does not depend on the converted text being right — which is exactly what a broken table does not
    give us. Whatever is left is aligned by content, order-preserving, so a table that fails to match
    is skipped instead of dragging every later pair onto the wrong neighbour.
    """
    pairs: list[tuple[int, int]] = []
    used_md: set[int] = set()
    used_pdf: set[int] = set()

    by_cap_md: dict[str, list[int]] = {}
    for i, t in enumerate(md_tables):
        if t.caption:
            by_cap_md.setdefault(t.caption, []).append(i)
    by_cap_pdf: dict[str, list[int]] = {}
    for j, t in enumerate(pdf_tables):
        if t.caption:
            by_cap_pdf.setdefault(t.caption, []).append(j)

    for caption, md_ids in by_cap_md.items():
        pdf_ids = by_cap_pdf.get(caption)
        if not pdf_ids:
            continue
        if len(md_ids) == 1 and len(pdf_ids) == 1:
            i, j = md_ids[0], pdf_ids[0]
            # Same caption is strong evidence, but a grossly different table is still refused.
            if _acceptable(md_tables[i], pdf_tables[j]) or (
                _keys_match(md_tables[i].key, pdf_tables[j].key) and _recall(md_tables[i].text, pdf_tables[j].text()) >= 0.5
            ):
                pairs.append((i, j))
                used_md.add(i)
                used_pdf.add(j)
        elif len(md_ids) == len(pdf_ids):
            for i, j in zip(md_ids, pdf_ids):
                if _acceptable(md_tables[i], pdf_tables[j]):
                    pairs.append((i, j))
                    used_md.add(i)
                    used_pdf.add(j)

    rest_md = [i for i in range(len(md_tables)) if i not in used_md]
    rest_pdf = [j for j in range(len(pdf_tables)) if j not in used_pdf]
    pairs.extend(_best_alignment(md_tables, pdf_tables, rest_md, rest_pdf))
    pairs.sort()
    return pairs


def _best_alignment(
    md_tables: list[MdTable], pdf_tables: list[PdfTable], md_ids: list[int], pdf_ids: list[int]
) -> list[tuple[int, int]]:
    """Order-preserving alignment of two index lists by summed content score."""
    n, m = len(md_ids), len(pdf_ids)
    if not n or not m:
        return []
    score: dict[tuple[int, int], float] = {}
    for a, i in enumerate(md_ids):
        md = md_tables[i]
        for b, j in enumerate(pdf_ids):
            pdf = pdf_tables[j]
            if not _keys_match(md.key, pdf.key):
                continue
            if not _acceptable(md, pdf):
                continue
            score[(a, b)] = _recall(md.text, pdf.text())

    best = [[0.0] * (m + 1) for _ in range(n + 1)]
    take = [[False] * (m + 1) for _ in range(n + 1)]
    for a in range(1, n + 1):
        row, prev = best[a], best[a - 1]
        for b in range(1, m + 1):
            value = max(row[b - 1], prev[b])
            s = score.get((a - 1, b - 1))
            if s is not None:
                joined = prev[b - 1] + s
                if joined > value:
                    value = joined
                    take[a][b] = True
            row[b] = value

    pairs: list[tuple[int, int]] = []
    a, b = n, m
    while a > 0 and b > 0:
        if take[a][b]:
            pairs.append((md_ids[a - 1], pdf_ids[b - 1]))
            a -= 1
            b -= 1
        elif best[a][b] == best[a - 1][b]:
            a -= 1
        else:
            b -= 1
    pairs.reverse()
    return pairs


@dataclass
class RebuildStats:
    pdf_tables: int = 0
    md_tables: int = 0
    replaced: int = 0
    by_kind: Counter = field(default_factory=Counter)


def _tag_gap(s: str) -> str:
    """Drop whitespace that sits between tags, and nothing else."""
    return re.sub(r">\s+<", "><", s.strip())


def prettify_html_tables(md: str) -> tuple[str, int]:
    """Put each HTML table row on its own line. Cell text is unchanged.

    MinerU emits `<table><tr>…</tr><tr>…</tr></table>` as a single line. A blank line
    would split the reader block, so rows are separated by one newline only. A table is
    left untouched when the rewrite would not be byte-for-byte the same once whitespace
    between tags is ignored — that is what a missing `</tr>` looks like.
    """
    wrapped = 0

    def one(m: re.Match) -> str:
        nonlocal wrapped
        table = m.group(0)
        opener = re.match(r"<table\b[^>]*>", table, re.I)
        if opener is None or not table.lower().endswith("</table>"):
            return table
        body = table[opener.end() : -len("</table>")]
        if re.search(r"<table\b", body, re.I):
            return table
        rows = re.findall(r"<tr\b[^>]*>.*?</tr>", body, flags=re.I | re.S)
        if not rows:
            return table
        pretty = opener.group(0) + "\n" + "\n".join(row.strip() for row in rows) + "\n</table>"
        if _tag_gap(pretty) != _tag_gap(table):
            return table
        if "\n" not in table:
            wrapped += 1
        return pretty

    return _HTML_TABLE.sub(one, md), wrapped


def rebuild_markdown(md: str, pages: list[str], pdf_path=None, geometry: bool = False) -> tuple[str, RebuildStats]:
    """Replace MinerU tables with the text-layer table wherever the two can be shown to be the same one."""
    pdf_tables = parse_document(pages, pdf_path, geometry)
    md_tables = find_md_tables(md)
    stats = RebuildStats(len(pdf_tables), len(md_tables))
    pairs = align_tables(md_tables, pdf_tables)
    stats.replaced = len(pairs)
    for _mi, pi in pairs:
        stats.by_kind[pdf_tables[pi].kind] += 1
    out = md
    # Second-pass pairs are appended, not interleaved, so document order is not the list order.
    # Replace from the end of the file or a later edit shifts the earlier offsets.
    for mi, pi in sorted(pairs, key=lambda ip: md_tables[ip[0]].start, reverse=True):
        table = md_tables[mi]
        out = out[: table.start] + pdf_tables[pi].html() + out[table.end :]
    # Prose outside the rebuilt tables still has `server.The` where a line break ate the space.
    # Every HTML table, replaced or not, is one row per line afterwards.
    out, _wrapped = prettify_html_tables(fix_sentence_space(out))
    return out, stats


def _self_check() -> None:
    """The two layouts this module exists for, copied from the PDF text layer."""
    enum_page = """
Table 25 — Request message SubFunction parameter definition
Bit 6-0 Description Cvt Mnemonic
0016 ISOSAEReserved M ISOSAERESRVD
  This value is reserved by this document.
0116 defaultSession M DS
  This diagnostic session enables the default diagnostic session in the
server(s) and does not support any diagnostic application timeout
handling provisions.
10.2.2.3 Request message data-parameter definition
""".strip()
    tables = parse_pages([enum_page])
    assert len(tables) == 1, tables
    assert len(tables[0].rows) == 2
    assert "<b>ISOSAEReserved</b>" in tables[0].rows[0][1]
    assert "reserved by this document" in tables[0].rows[0][1]
    assert "defaultSession" in tables[0].rows[1][1]
    assert "does not support" in tables[0].rows[1][1]
    assert "10.2.2.3" not in tables[0].text()

    message_page = """
Table 24 — Request message definition
A_Data byte Parameter Name Cvt Byte value Mnemonic
#1 DiagnosticSessionControl Request SID M 1016 DSC
#2 SubFunction = [ diagnosticSessionType ] M 0016 to FF16 LEV_DS_
""".strip()
    tables = parse_pages([message_page])
    assert len(tables) == 1 and len(tables[0].rows) == 2
    assert "10" + SUB16 in tables[0].rows[0][3]
    assert "LEV_DS_" in tables[0].rows[1][4]

    trace_page = """
0,9996 1 7E0 Phys. Request 8 10 FF 36 01 02 03 04 05 TD message-FF
0,0001 1 7E8 Response 8 30 00 00 AA AA AA AA AA FlowControl
: : : : : : :
0,0011 1 7E8 Response 8 02 76 01 AA AA AA AA AA TD message-SF
""".strip()
    tables = parse_pages([trace_page])
    assert len(tables) == 1 and len(tables[0].rows) == 4
    assert tables[0].rows[2][0] == ":"

    flat = "<table><tr><td>a</td></tr><tr><td>b</td></tr></table>"
    pretty, n = prettify_html_tables("before\n" + flat + "\n\nafter")
    assert n == 1
    assert pretty == "before\n<table>\n<tr><td>a</td></tr>\n<tr><td>b</td></tr>\n</table>\n\nafter"
    assert prettify_html_tables(pretty)[0] == pretty


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("spec", nargs="*", help="document id; default both ISO specs")
    ap.add_argument("--apply", action="store_true", help="write the rebuilt tables into <stem>.revised.md")
    ap.add_argument("--prettify", action="store_true", help="only wrap one-line HTML tables; do not re-read the PDF")
    ap.add_argument(
        "--geometry",
        action="store_true",
        help="also read tables from the PDF's ruling lines (a review aid; row attribution can slip)",
    )
    args = ap.parse_args(argv)
    _self_check()
    if args.prettify:
        from iso_viewer_dataset import REPO

        docs = {
            "ISO_14229-1-2020": REPO / "autosar/dm/markdown/ISO_14229-1-2020/ISO_14229-1-2020.revised.md",
            "ISO_13400-2-2019": REPO / "autosar/dm/markdown/ISO_13400-2-2019/ISO_13400-2-2019.revised.md",
        }
        for spec in args.spec or list(docs):
            path = docs[spec]
            original = path.read_text(encoding="utf-8")
            pretty, wrapped = prettify_html_tables(original)
            print(f"{spec}: wrapped {wrapped} one-line HTML tables")
            if args.apply and pretty != original:
                path.write_text(pretty, encoding="utf-8")
                print(f"  wrote {path.relative_to(REPO).as_posix()}")
        return 0
    from pathlib import Path

    from iso_markdown_clean import strip_header_footer
    from iso_viewer_dataset import REPO
    from pypdf import PdfReader

    docs = {
        "ISO_14229-1-2020": (
            REPO / "autosar/dm/iso/ISO 14229-1-2020.pdf",
            REPO / "autosar/dm/markdown/ISO_14229-1-2020/ISO_14229-1-2020.revised.md",
        ),
        "ISO_13400-2-2019": (
            REPO / "autosar/dm/iso/ISO 13400-2-2019.pdf",
            REPO / "autosar/dm/markdown/ISO_13400-2-2019/ISO_13400-2-2019.revised.md",
        ),
    }
    wanted = args.spec or list(docs)
    for spec in wanted:
        pdf_path, md_path = docs[spec]
        reader = PdfReader(str(pdf_path))
        pages = [strip_header_footer(p.extract_text() or "") for p in reader.pages]
        original = md_path.read_text(encoding="utf-8")
        rebuilt, stats = rebuild_markdown(original, pages, pdf_path, geometry=args.geometry)
        print(
            f"{spec}: pdf tables {stats.pdf_tables}, markdown tables {stats.md_tables}, "
            f"replaced {stats.replaced} ({', '.join(f'{k}={v}' for k, v in sorted(stats.by_kind.items()))})"
        )
        if args.apply and rebuilt != original:
            md_path.write_text(rebuilt, encoding="utf-8")
            print(f"  wrote {md_path.relative_to(REPO).as_posix()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
