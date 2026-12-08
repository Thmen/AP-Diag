"""Text-level cleaning of a MinerU-converted ISO specification Markdown.

MinerU writes LaTeX where the PDF prints plain text (`$2 7 _ { 1 6 }$` for `27₁₆`), drops the space
at a line break, and occasionally repeats a fragment dozens of times. These helpers turn that back
into the text the PDF shows. They are pure text transforms: no PDF access, no knowledge of the
viewer dataset.

`scripts/normalize_iso_markdown.py` applies them to the Markdown file itself, so the source stays
greppable and readable; `build_iso_viewer_index.py` keeps them for the structural repairs that do
need the PDF (table cells, bold titles, page markers).
"""

from __future__ import annotations

import re

SUB16 = "\u2081\u2086"  # ₁₆



LATEX_CHAR_SYMBOLS = {
    "geq": "≥", "ge": "≥", "leq": "≤", "le": "≤", "neq": "≠", "ne": "≠",
    "times": "×", "pm": "±", "mp": "∓", "cdot": "·", "cdots": "···",
    "ldots": "…", "dots": "…",
    "rightarrow": "→", "to": "→", "leftarrow": "←", "infty": "∞", "circ": "°",
    "mu": "µ", "percent": "%", "colon": ":", "#": "#", "&": "&", "_": "_",
    "prime": "\u2032", "bullet": "\u2022", "ast": "*", "backslash": "\\",
    # MinerU turns the `C` of a word split across a line into a stray `\complement`.
    "complement": "C",
    "rangle": ")", "langle": "(", "lbrace": "{", "rbrace": "}", "vert": "|",
    "lvert": "|", "rvert": "|", "sim": "~", "approx": "≈", "angle": "∠",
}
LATEX_WORD_SYMBOLS = {"quad": " ", "qquad": " ", "prime": "\u2032"}
LATEX_STRUCTURE = {
    "left", "right", "big", "Big", "bigg", "Bigg", "begin", "end",
    "mathrm", "mathbf", "mathsf", "mathit", "mathfrak", "mathcal", "mathbb",
    "boldsymbol", "text", "operatorname", "mbox", "overline", "underline",
}
LATEX_COMMAND = re.compile(r"\\[a-zA-Z]+")
SPACED_RUN = re.compile(r"(?<![0-9A-Za-z])[0-9A-Za-z](?:[ ][0-9A-Za-z])+(?![0-9A-Za-z])")
SUB_DIGITS = str.maketrans("0123456789", "₀₁₂₃₄₅₆₇₈₉")


# --------------------------------------------------------------------------- text cleanup



def norm(s: str) -> str:
    s = s.replace("\\_", "_")
    s = re.sub(r"\\[a-zA-Z]+", "", s)
    return re.sub(r"[^a-z0-9]", "", s.lower())



def _restore_hex_base(s: str, seg: str, *, allow_letters: bool) -> str:
    """A byte value that lost its base in the PDF text (`586`, `SB16`) becomes `58₁₆` / `5B₁₆`.

    Only spans that really carried a base are candidates: the conditional flag `C1` (`\\mathsf C_{ 1 }`)
    is not the value `C1₁₆`, so a span without `16`/`i6` is left alone.
    """
    if not re.search(r"(?:\d[^A-Za-z0-9]{0,3}6|i\s*6|\\AA)", seg):
        return s
    compact = re.sub(r"<[^>]+>|[\s_^{}]", "", s)
    if SUB16 in compact:
        return s
    compact = re.sub(r"(?:16|i6)$", "", compact, flags=re.I).replace("S", "5")
    compact = re.sub(r"(?<=[0-9A-F])i$", "", compact)  # `58\i6` — the i is the base's `1`
    m = re.fullmatch(r"\(?([0-9A-F]{2})\)?:?", compact)
    if not m or (not allow_letters and not re.search(r"\d", m.group(1))):
        return s
    body = f"{m.group(1)}{SUB16}"
    return f"({body})" if compact.startswith("(") else body


def _collapse_repeats(s: str) -> str:
    """MinerU sometimes repeats the same fragment dozens of times (`andbyte12andbyte12…`).

    The PDF has the sentence once, so a repeated tail is cut back to its first occurrence, and a
    tail of nothing but `and`/`by`/digits (the leftovers of such a run) is dropped entirely.
    """
    for period in range(2, 60):
        i = 0
        while i + 3 * period <= len(s):
            unit = s[i : i + period]
            run = 1
            while s[i + run * period : i + (run + 1) * period] == unit:
                run += 1
            if run >= 3 and period >= 6:
                s = s[: i + period] + s[i + run * period :]
            else:
                i += 1
    # `…byte12=7A₁₆andby16and19…`: a tail of nothing but connectors and bare numbers is the leftover
    # of the repeated run, so the sentence ends at the last real value.
    m = re.search(r"\s*(?:and|by)[A-Za-z0-9₁₆]*(?:\s*(?:and|by)[A-Za-z0-9₁₆]*)+\s*$", s)
    if m:
        s = s[: m.start()].rstrip()
    return s



def _delatex_segment(seg: str, *, bare_hex: bool = True, bare_hex_letters: bool = False) -> str:
    """Turn one `$…$` span into display text.
    MinerU writes every glyph as its own token ("2 A" is `2A`) and keeps the LaTeX structure, so a
    plain space inside a span separates glyphs; `~`, `\\ ` and `\\quad` are the real word spaces.
    """
    out: list[tuple[str, str]] = []  # (character, script); script is "", "sub" or "sup"
    # `\\mathrm` is a doubled escape from MinerU; a real row break is `\\` before `{` or `\`.
    seg = re.sub(r"\\\\(?=[a-zA-Z])", r"\\", seg)
    seg = seg.replace("\\_", "\x03")  # `A\_SI` escapes a literal underscore, not a subscript
    # `\i 6` / `\r 6` are the base `16` with the `1` misread as a letter.
    seg = re.sub(r"\\\s*[ilIL]\s*6(?!\s*[0-9A-F])", "16", seg)
    # MinerU leaves groups unbalanced (`$\mathrm{C} } 9_{ 1 6$`); close them before the span ends.
    if seg.count("{") > seg.count("}"):
        seg += "}" * (seg.count("{") - seg.count("}"))
    GLYPH, WORD = "\x01", "\x02"
    i, n = 0, len(seg)

    def push(ch: str, sc: str = "") -> None:
        out.append((ch, sc))

    while i < n:
        c = seg[i]
        if c == " ":
            push(GLYPH)
            i += 1
            continue
        if c == "\\":
            # `\ r` is a command with a stray space (`\r`), while `\ ` alone is a word space.
            k = i + 1
            while k < n and seg[k] == " ":
                k += 1
            if k > i + 1 and k < n and not seg[k].isalpha():
                push(WORD)
                i = k
                continue
            if k < n and seg[k] == "\\":
                push(WORD)  # the second backslash of a `\\` row break
                i = k + 1
                continue
            if k < n and seg[k] in ",;:":
                push(WORD)
                i = k + 1
                continue
            if k < n and seg[k] == "!":
                i = k + 1
                continue
            i = k
            m = re.match(r"[a-zA-Z]+", seg[i:])
            if m:
                name = m.group(0)
                i += len(name)
                if name in ("begin", "end"):
                    k = seg.find("}", i)
                    i = n if k < 0 else k + 1
                    if name == "begin":
                        # The column spec follows the environment name: `{array}{ r l r }`.
                        while i < n and seg[i] == " ":
                            i += 1
                        if i < n and seg[i] == "{":
                            depth, k = 1, i + 1
                            while k < n and depth:
                                depth += {"{": 1, "}": -1}.get(seg[k], 0)
                                k += 1
                            i = k
                    continue
                if name in LATEX_STRUCTURE:
                    continue
                if name in LATEX_WORD_SYMBOLS:
                    push(LATEX_WORD_SYMBOLS[name])
                    continue
                if name in LATEX_CHAR_SYMBOLS:
                    for ch in LATEX_CHAR_SYMBOLS[name]:
                        push(ch)
                    continue
                if name in ("i", "l", "I", "L"):
                    continue  # MinerU reads the `1` of a subscript `16` as i/l
                if name in ("Theta", "ominus", "oplus"):
                    push("to")  # `\Theta` is the OCR of the `to` between two values
                    continue
                continue
            # A one-character escape is MinerU noise (`\i`, `\r`); only known punctuation survives.
            if i < n and seg[i] in "()[]{}<>|/":
                push(seg[i])
            i += 1
            continue
        if c == "~":
            push(WORD)
            i += 1
            continue
        if c in "{}":
            i += 1
            continue
        if c == "&":
            push(WORD)
            i += 1
            continue
        if c in "_^":
            sc = "sub" if c == "_" else "sup"
            i += 1
            while i < n and seg[i] == " ":
                i += 1
            if i < n and seg[i] == "{":
                depth, k = 1, i + 1
                while k < n and depth:
                    depth += {"{": 1, "}": -1}.get(seg[k], 0)
                    k += 1
                # An unclosed group runs to the end of the span; keep its content, not the brace.
                inner = seg[i + 1 : k - 1 if depth == 0 else k]
                inner = re.sub(r"<[^>]+>" + f"|[{GLYPH}{WORD}]", "", _delatex_segment(inner, bare_hex=False))
                for ch in inner:
                    push(ch, sc)
                i = k
            elif i < n:
                push(seg[i], sc)
                i += 1
            continue
        if c == "$":
            i += 1
            continue
        if c == "\x03":
            push("_")
            i += 1
            continue
        push(c)
        i += 1

    # Group script runs; a subscript `16` is the ISO hex base, `t` + subscript `0` a misread `to`.
    merged: list[str] = []
    for ch, sc in out:
        if sc == "sub":
            merged.append(f"<sub>{ch}</sub>")
        elif sc == "sup":
            merged.append(f"<sup>{ch}</sup>")
        else:
            merged.append(ch)
    s = "".join(merged)
    # A subscript `1` followed by `6` is the base, also when the group or the tag was left unclosed.
    s = re.sub(r"<sub>1</sub>\s*6", SUB16, s)
    s = s.replace("<sub>1</sub>6</sub>", SUB16)
    s = re.sub(r"(<sup>[^<]*</sup>)+", lambda m: f"<sup>{''.join(re.findall(r'<sup>([^<]*)</sup>', m.group(0)))}</sup>", s)
    s = re.sub(r"<sup>\u2032\u2032</sup>", "\u203d", s)
    s = re.sub(r"\?<sup>\u203d</sup>", "\u201d", s)
    # MinerU marks the curly quotes around a quoted value as super-scripted bullet / double prime.
    s = re.sub(r"<sup>\s*[\u2022\u00b7]\s*</sup>", "\u201c", s)
    s = re.sub(r"\?<sup>\u203d</sup>", "\u201d", s)
    s = s.replace("\u203d", "\u201d")
    s = re.sub(r"<sup>\u2032</sup>", "\u2032", s)
    s = s.replace("<sub>1</sub><sub>6</sub>", SUB16)
    s = s.replace("<sub>1</sub> <sub>6</sub>", SUB16)
    s = s.replace("<sub>16</sub>", SUB16)
    # A span cut inside the base ends on a lone sub-scripted `1` (`5D<sub>1</sub>`); `C<sub>1</sub>` is a flag.
    s = re.sub(r"(?<=[0-9A-F][0-9A-F])<sub>1</sub>$", SUB16, s)
    s = re.sub(r"(<sup>[^<]*</sup>)+", lambda m: f"<sup>{''.join(re.findall(r'<sup>([^<]*)</sup>', m.group(0)))}</sup>", s)
    s = s.replace(GLYPH, "").replace(WORD, " ")
    s = re.sub(r"\s+", " ", s)
    # Collapse before spacing is normalised, or the repeats no longer line up token for token.
    s = _collapse_repeats(s)
    s = s.replace("tto", "to")
    # `00₁₆<sub>-</sub>FF₁₆` is the range `00₁₆ to FF₁₆` with a mangled separator.
    # `00₁₆to<sup>FF₁₆</sup>` is a range whose separator and upper bound MinerU pushed into a superscript.
    s = re.sub(r"(₁₆)\s*t?o?\s*<sup>\s*([0-9A-F]+)" + SUB16 + r"</sup>", r"\1 to \2" + SUB16, s)
    # `00₁₆-\\mathrm{FF}₁₆` / `00₁₆-FF₁₆` are dashed ranges; the rest of the document spells ranges `to`.
    # Require the upper bound to be at least two hex digits, so `DID FF00₁₆ – 4 bytes` keeps its dash.
    s = re.sub(r"(₁₆)\s*-\s*(?=[0-9A-F]{2})", "\\1 to ", s)
    # `00₁₆<sup>-</sup>FF₁₆` is the range `00₁₆ to FF₁₆` with the separator misread as a superscript.
    s = re.sub(r"(₁₆)\s*<sup>\s*[-–—~]\s*</sup>\s*(?=[0-9A-F])", r"\1 to ", s)
    s = re.sub(r"(₁₆)\s*<sub>\s*[-–—~,;]\s*</sub>\s*(?=[0-9A-F])", r"\1 to ", s)
    s = re.sub(r"(₁₆)\s*<sub>\s*</sub>\s*(?=[0-9A-F])", r"\1 to ", s)
    # `t_{0}` / `t 0` / `t0` between two hex values is an OCR'd `to`.
    s = re.sub(r"(?<=[0-9A-F]₁₆)\s*t(?:<sub>0?</sub>|\s?0)?\s*(?=[0-9A-F])", " to ", s)
    s = re.sub(r"(?<=[0-9A-F]₁₆)\s*t(?:<sub>0?</sub>|\s?0)?\s*(?=\d)", " to ", s)
    s = re.sub(r"([,;:])(?=[^\s])", r"\1 ", s)
    s = re.sub(r"\(\s+", "(", s)
    s = re.sub(r"\s+", " ", s).strip()
    # MinerU runs the words of an emphasised run together: `andbyte12=` is `and byte12=`.
    s = re.sub(r"(?<=[0-9A-Fa-f]₁₆)(?:and|or|by)(?=[a-z0-9#])", lambda m: f" {m.group(0)} ", s)
    s = re.sub(r"(?<=[a-z])(?=and(?:byte|by|19)\b)", " ", s)
    s = re.sub(r"(?<=[a-z])(?=byte\b)", " ", s)
    # Punctuation pushed into a subscript (`2109196B₁₆<sub>.</sub>`) belongs in the sentence.
    s = re.sub(r"<sub>\s*([.,;:·\u2022])\s*</sub>", lambda m: "." if m.group(1) in "·\u2022" else m.group(1), s)
    s = re.sub(r"<sub>\s*</sub>", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\.\s*\.\s*\.", "\u2026", s)
    # `A_SI`: an unescaped underscore would start emphasis in Markdown.
    s = re.sub(r"(?<=[A-Za-z0-9])_(?=[A-Za-z0-9])", r"\\_", s)
    # A bare byte value lost its base: `58` / `SB16` are `58₁₆`, but the conditional flags `C1`/`C2` are not values.
    if bare_hex:
        s = _restore_hex_base(s, seg, allow_letters=bare_hex_letters)
    s = _collapse_repeats(s)
    return s.strip()


def _delatex_display(seg: str) -> str:
    """`$$ … $$`: MinerU keeps the LaTeX; the prose inside it is what the PDF prints."""
    out = _delatex_segment(seg.strip().strip("$").strip())
    out = re.sub(r"^[\s\-&]+", "", out)
    out = re.sub(r"^(?:r ?l ?r?)\s*-?\s*", "", out)  # the `{ r l r }` column spec of the array
    return re.sub(r"\s+", " ", out).strip()


def delatex(text: str) -> str:
    text = re.sub(r"\$\$([\s\S]{1,4000}?)\$\$", lambda m: _delatex_display(m.group(1)), text)
    text = re.sub(r"(?<!\\)\$([^$\n]{1,3000}?)(?<!\\)\$", lambda m: _delatex_segment(m.group(1)), text)
    # `\$Level` / `\$DataParam` are the literal parameter names, not math delimiters.
    return text.replace("\\$", "$")



HEX_PLAIN_RE = re.compile(r"(?<![\w.:/\-])(?<!ISO )(?<!IEC )(?<!ISO°)((?:[0-9A-F]{2}){1,4})16(?![\w])")
# A digit run glued to a converted subscript (`F3₁₆` + `0016`) is a converter artefact, not a value.
STRAY_AFTER_HEX = re.compile(r"(?<=[0-9A-F]" + SUB16 + r")([0-9A-F]{2})16\b")


def hexify(text: str) -> str:
    text = HEX_PLAIN_RE.sub(lambda m: f"{m.group(1)}{SUB16}", text)
    text = re.sub(r"\b([0-9A-F]{2})16(?=[0-9A-F]{2}" + SUB16 + ")", lambda m: f"{m.group(1)}{SUB16} ", text)
    # `F3₁₆` immediately followed by `0016` came from `$\mathrm{F}3_{16}$ 0016`: the second run is noise.
    return STRAY_AFTER_HEX.sub("", text)


WORD_RE = re.compile(r"[A-Za-z][A-Za-z0-9_]*")
SENTENCE_STARTERS = {
    "This", "The", "These", "If", "In", "It", "For", "When", "Each", "A", "An", "No", "Only", "Any", "All",
    "Note", "NOTE", "EXAMPLE", "See", "Refer", "Date", "Signature", "Certificate", "Delivered", "Setting",
}



def build_glue_map(pages: list[str]) -> dict[str, str]:
    """MinerU drops the space at PDF line breaks ("required tosupport"); rebuild those joins from the PDF text layer.

    The same loss happens inside table cells, where a wrapped line starts the next cell with a
    lower-case word glued to the previous one ("the" + "parameter value"). Those are collected too, so
    `fix_glue` can split them; a join that exists as a real word in the PDF is never rewritten.
    """
    vocab: set[str] = set()
    pairs: dict[str, str] = {}
    for page in pages:
        lines = [ln.strip() for ln in page.splitlines() if ln.strip()]
        for ln in lines:
            vocab.update(WORD_RE.findall(ln))
        for a_ln, b_ln in zip(lines, lines[1:]):
            a = WORD_RE.findall(a_ln)
            b = WORD_RE.findall(b_ln)
            if not a or not b:
                continue
            if a_ln.endswith(a[-1]) and b_ln.startswith(b[0]):
                left, right = a[-1], b[0]
                if right[0].islower():
                    pairs[left + right] = f"{left} {right}"
                elif right in SENTENCE_STARTERS:
                    pairs[left + right] = f"{left}<br>{right}"
            # A cell that wraps restarts with a lower-case word; the previous cell ends the sentence.
            elif a_ln.endswith(a[-1]):
                first = WORD_RE.match(b_ln)
                if first and first.group(0)[0].islower() and len(first.group(0)) >= 3:
                    pairs[first.group(0) + a[-1]] = f"{a[-1]} {first.group(0)}"
                    # the same join with the first word capitalised (`Forexample` after a full stop)
                    pairs[first.group(0).capitalize() + a[-1]] = f"{a[-1]} {first.group(0).capitalize()}"
    return {k: v for k, v in pairs.items() if k not in vocab}


def fix_glue(text: str, glue: dict[str, str]) -> str:
    """Split a word only when the PDF line break produced that exact spelling.

    A lower-case join (`theclient`) must not also split the camelCase identifier
    `defaultSession`, which lower-cases to the same key.
    """

    def repl(m: re.Match) -> str:
        word = m.group(0)
        return glue.get(word, word)

    parts = re.split(r"(<[^>]+>|!\[[^\]]*\]\([^)]*\))", text)
    for i in range(0, len(parts), 2):
        parts[i] = WORD_RE.sub(repl, parts[i])
    return "".join(parts)


# `server.The` — the space after the full stop was the line break MinerU dropped.
# Limited to sentence starters so `A_Data.A_PCI` (a dotted identifier) is left alone.
_SENTENCE_DOT = re.compile(
    r"(?<=[a-z])\.(?=(?:The|This|These|Those|That|They|It|Its|In|If|For|When|Where|While|No|Each|All|Any|See|Refer|However|Therefore)\b)"
)
_EG_DOT = re.compile(r"(?<=\b(?:e\.g|i\.e))\.(?=[A-Za-z])")


def fix_sentence_space(text: str) -> str:
    """Put back the space MinerU drops between a full stop and the next sentence."""
    parts = re.split(r"(<[^>]+>|!\[[^\]]*\]\([^)]*\))", text)
    for i in range(0, len(parts), 2):
        parts[i] = _EG_DOT.sub(". ", _SENTENCE_DOT.sub(". ", parts[i]))
    return "".join(parts)


_ISO_RUNNING = re.compile(r"^ISO \d[\w.:\-]*\(E\)$")
_ROMAN_PAGE = re.compile(r"[ivx]{1,6}")
_WATERMARK = re.compile(r"^[-`',.\s]{12,}$")


def strip_header_footer(page_text: str) -> str:
    out = []
    for ln in page_text.splitlines():
        t = ln.strip()
        if not t:
            continue
        if _ISO_RUNNING.match(t) or "All rights reserved" in t or t.startswith("© ISO"):
            continue
        if t.startswith("Copyright International Organization"):
            continue
        if re.fullmatch(r"\d{1,3}", t) or _ROMAN_PAGE.fullmatch(t):
            continue
        if _WATERMARK.match(t):
            continue
        out.append(ln.rstrip())
    return "\n".join(out)


