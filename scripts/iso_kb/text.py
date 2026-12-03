"""Block text as stored in the dataset (Markdown with a little HTML) -> text for agents, plain text for the index.

Dataset markup (see build_iso_viewer_index.py): `<a class="xref" data-ref="table:22">Table 22</a>` cross references,
`<p class="caption" id="tbl-22">Table 22 — …</p>` captions, `<table>` with `rowspan` / `colspan` cells,
`![](./images/<file>)` figures, `XX₁₆` hexadecimal.
"""

from __future__ import annotations

import html
import re

from .normalize import hex_display

XREF_RE = re.compile(r'<a class="xref" data-ref="([^"]+)">(.*?)</a>', re.S)
CAPTION_RE = re.compile(r'<p class="caption" id="([^"]+)">((Table|Figure)\s+([\w.]+)\s+[—–-]\s*.*?)</p>', re.S)
TRIVIAL_SPAN_RE = re.compile(r"\s(?:rowspan|colspan)=\"?1\"?(?=[\s>])")
IMAGE_RE = re.compile(r"!\[([^\]]*)\]\(\./images/([^)\s]+)\)")
TAG_RE = re.compile(r"</?(?:a|p|table|tr|td|th|thead|tbody|br|b|i|sub|sup|div|span)\b[^>]*>", re.I)
# Underscores inside identifiers (P2Server_max, A_PCI) are content, not emphasis.
MD_MARK_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)|[*`|#>]+|(?<![A-Za-z0-9])_+|_+(?![A-Za-z0-9])")


def xrefs(md: str) -> list[str]:
    out: list[str] = []
    for m in XREF_RE.finditer(md):
        if m.group(1) not in out:
            out.append(m.group(1))
    return out


def with_zh_captions(md: str, captions_zh: dict[str, str]) -> str:
    """Caption-only blocks have no `zh`; their Chinese caption lives in the block's `captionsZh`."""

    def sub(m: re.Match) -> str:
        zh = captions_zh.get(m.group(1))
        if not zh:
            return m.group(0)
        word = "表" if m.group(3) == "Table" else "图"
        return f'<p class="caption" id="{m.group(1)}">{word} {m.group(4)} — {zh}</p>'

    return CAPTION_RE.sub(sub, md)


def agent_text(md: str, image_base: str, hex_mode: str) -> str:
    """Readable and lossless: tables stay HTML (merged cells survive), only the `rowspan=1 colspan=1` noise goes."""
    s = XREF_RE.sub(lambda m: m.group(2), md)
    s = CAPTION_RE.sub(lambda m: f"**{m.group(2).strip()}**", s)
    s = TRIVIAL_SPAN_RE.sub("", s)
    s = IMAGE_RE.sub(lambda m: f"[image: {image_base}{m.group(2)}]", s)
    return hex_display(s, hex_mode)


def plain_text(md: str) -> str:
    """As plainText() in viewer/src/data.ts (used for indexing and snippets), except that it keeps underscores inside words."""
    s = TAG_RE.sub(" ", md)
    s = MD_MARK_RE.sub(" ", s)
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def snippet(text: str, terms: list[str], width: int = 240) -> str:
    low = text.lower()
    at = -1
    for t in terms:
        i = low.find(t.lower())
        if i >= 0 and (at < 0 or i < at):
            at = i
    if at < 0:
        return text[:width] + ("…" if len(text) > width else "")
    s = max(0, at - 60)
    return ("…" if s else "") + text[s : s + width] + ("…" if s + width < len(text) else "")
