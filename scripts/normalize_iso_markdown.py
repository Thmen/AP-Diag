"""Derive `<stem>.revised.md` from MinerU's `<stem>.raw.md`, recording the noise it fixes.

MinerU writes LaTeX where the PDF prints plain text (`$2 7 _ { 1 6 }$` for `27₁₆`), drops the space at
a line break, and sometimes repeats a fragment dozens of times. This script turns that back into the
text the PDF shows.

Two files, one direction:

    <stem>.raw.md      exactly what MinerU produced; never edited, so re-converting overwrites it and
                       nothing of ours is lost
    <stem>.revised.md  derived from raw, always re-creatable from scratch; `git diff raw revised` is
                       the erratum list

Order of derivation matters: `repair_iso_markdown.py` matches MinerU's *own* text, so it runs on raw —
through `--raw` it reads `<stem>.raw.md` and writes the passages into `<stem>.revised.md` first. This
script then reads that file when it exists, so the repairs survive the text pass. Running this script
on its own (without a prior repair) starts from raw again.

`<stem>.normalize.md` records what the conversion got wrong and which passages were repaired by hand.

Usage:
  uv run --project scripts scripts/repair_iso_markdown.py --apply      # 1. passages, from raw
  uv run --project scripts scripts/normalize_iso_markdown.py --apply   # 2. text pass, records noise
  uv run --project scripts scripts/build_iso_viewer_index.py           # 3. dataset
  uv run --project scripts scripts/normalize_iso_markdown.py           # dry run
  uv run --project scripts scripts/normalize_iso_markdown.py ISO_13400-2-2019 --apply
"""

from __future__ import annotations

import argparse
import re
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from iso_markdown_clean import SUB16, delatex, fix_sentence_space, hexify
from iso_viewer_dataset import REPO

# Each document has two Markdown files:
#   <stem>.raw.md      MinerU output, never edited — re-converting overwrites it and nothing is lost
#   <stem>.revised.md  derived from raw by this script + repair_iso_markdown.py; rebuilt from scratch
# The viewer build reads the revised file.
DOCS = {
    "ISO_14229-1-2020": REPO / "autosar/dm/markdown/ISO_14229-1-2020",
    "ISO_13400-2-2019": REPO / "autosar/dm/markdown/ISO_13400-2-2019",
}


def paths(spec: str) -> tuple[Path, Path]:
    """(raw, revised) for a document id."""
    d = DOCS[spec]
    return d / f"{spec}.raw.md", d / f"{spec}.revised.md"

# Counted on the *original* text, before any transform, so the record describes what MinerU produced.
PROBES: list[tuple[str, str, re.Pattern]] = [
    ("公式被拆成单个字符（`$2 7 _ { 1 6 }$` 之类）", "latex_inline", re.compile(r"\$[^$\n]{1,300}?\$")),
    ("公式里夹着结构命令（`\\mathrm`/`\\begin{array}` 等）", "latex_command", re.compile(r"\\(?:mathrm|mathbf|mathsf|mathfrak|begin|end|left|right|big)\b")),
    ("十六进制下标被误识别（`01r` / `\\AA` / `16t0`）", "hex_garbled", re.compile(r"[0-9A-F]{2}r(?![0-9A-Za-z])|\\AA|16t0")),
    ("转义下划线（表格外应保留，表格内需还原）", "escaped_underscore", re.compile(r"\\_")),
    ("HTML 实体转义（`&lt;sub&gt;` 等）", "escaped_entity", re.compile(r"&(?:lt|gt|amp|quot);")),
    ("同一片段被复读", "repeated_run", re.compile(r"(\b\w+\b[\s]*){6,}\1{2,}")),
]


@dataclass
class Stats:
    before: Counter = field(default_factory=Counter)
    changed_lines: int = 0
    total_lines: int = 0
    samples: dict[str, list[str]] = field(default_factory=dict)


def probe(text: str) -> Counter:
    out: Counter = Counter()
    for _label, key, rx in PROBES:
        n = len(rx.findall(text))
        if n:
            out[key] = n
    return out


def clean_line(line: str) -> str:
    """The text-level transforms, in the order the build script applies them."""
    out = fix_sentence_space(hexify(delatex(line)))
    # Inside an HTML table a `\\_` would show as a literal backslash; only Markdown prose needs it.
    if "<td" in out or "<table" in out:
        out = out.replace("\\_", "_")
    return out


def clean(text: str) -> tuple[str, Stats]:
    st = Stats()
    st.before = probe(text)
    lines = text.split("\n")
    st.total_lines = len(lines)

    # `$$ … $$` spans several lines, so the LaTeX pass has to see the whole block at once.
    joined = "\n".join(lines)
    blocks = re.split(r"(\n\s*\n)", joined)
    out_blocks: list[str] = []
    for chunk in blocks:
        if not chunk or chunk.isspace():
            out_blocks.append(chunk)
            continue
        new = delatex(chunk)
        if new != chunk:
            st.changed_lines += chunk.count("\n") + 1
        out_blocks.append(new)
    joined = "".join(out_blocks)

    # Then the per-line pass, for everything outside `$$ … $$` (hex values, table escapes).
    out: list[str] = []
    for ln in joined.split("\n"):
        new = clean_line(ln)
        if new != ln:
            st.changed_lines += 1
            if len(st.samples.get("line", [])) < 200:
                st.samples.setdefault("line", []).append(f"{ln[:100]}  →  {new[:100]}")
        out.append(new)
    return "\n".join(out), st


def render_record(spec: str, st: Stats, manual: list[str]) -> str:
    labels = {key: label for label, key, _ in PROBES}
    rows = [
        f"# {spec} — MinerU 转换噪声记录",
        "",
        "本文件由 `scripts/normalize_iso_markdown.py` 生成，记录 MinerU 产出 Markdown 里的文本级问题",
        "以及已被就地修正的内容。**重转 MinerU 会覆盖同名 `.md`，届时重跑 normalize 即可复原文本级修正；",
        "但下面「人工补录」一节的内容无法自动复原，必须按记录手工补回。**",
        "",
        "## 文本级噪声（已由 normalize 修正）",
        "",
        "| 类别 | 原始出现次数 |",
        "|------|--------------|",
    ]
    if st.before:
        for key, n in sorted(st.before.items(), key=lambda kv: -kv[1]):
            rows.append(f"| {labels.get(key, key)} | {n} |")
    else:
        rows.append("| （本文件未发现此类噪声） | 0 |")
    rows += [
        "",
        f"共 {st.total_lines} 行。",
        "",
        "修正内容：`$…$` 公式还原为 PDF 上的文字（含 16 进制下标 `₁₆`、量程 `to`、括号与运算符）；",
        "行断处丢失的空格按 PDF 文本层补回；表格单元格内的转义下划线还原；复读片段截断。",
        "上表的「原始出现次数」取自 MinerU 产出的那份文件（git 中最后一次提交的版本），",
        "因此在本文件已清洁后重跑，数字仍然是当初的规模。",
        "",
        "## 人工补录（MinerU 整段丢失，无法自动复原）",
        "",
    ]
    if manual:
        rows += [f"- {m}" for m in manual]
        rows.append("")
        rows.append("这些由 `scripts/repair_iso_markdown.py` 按 PDF 原文补回，重跑该脚本即可重复应用。")
    else:
        rows.append("（无）")
    rows.append("")
    return "\n".join(rows)


def manual_repairs(spec: str) -> list[str]:
    """The descriptions of the hand-written fixes that apply to this document."""
    try:
        import repair_iso_markdown as R
    except Exception:
        return []
    return [why for sp, why, _old, _new in R.FIXES if sp == spec]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("spec", nargs="*", default=None, help="document id(s); default: all")
    ap.add_argument("--apply", action="store_true", help="write the cleaned Markdown (default: dry run)")
    args = ap.parse_args(argv)

    specs = args.spec or list(DOCS)
    unknown = [s for s in specs if s not in DOCS]
    if unknown:
        raise SystemExit(f"unknown document(s): {', '.join(unknown)}")

    for spec in specs:
        raw_path, revised_path = paths(spec)
        if not raw_path.exists():
            print(f"skip {spec}: {raw_path.name} not found")
            continue
        # Start from the repaired file when repair_iso_markdown.py has already run, so its passages
        # survive this text pass; otherwise from MinerU's own output.
        source = revised_path if revised_path.exists() else raw_path
        original = source.read_text(encoding="utf-8")
        cleaned, st = clean(original)
        st.before = probe(raw_path.read_text(encoding="utf-8"))
        record = raw_path.parent / f"{spec}.normalize.md"
        manual = manual_repairs(spec)

        print(f"{spec}: start from {source.name}; {st.total_lines} lines, {st.changed_lines} lines differ")
        for key, n in sorted(st.before.items(), key=lambda kv: -kv[1]):
            print(f"    {key}: {n}")
        print(f"    manual repairs recorded: {len(manual)}")

        if not args.apply:
            continue
        if revised_path.exists() and revised_path.read_text(encoding="utf-8") == cleaned:
            print(f"    {revised_path.name} already up to date")
        else:
            revised_path.write_text(cleaned, encoding="utf-8", newline="\n")
            print(f"    wrote {revised_path.relative_to(REPO).as_posix()}")
        record.write_text(render_record(spec, st, manual), encoding="utf-8", newline="\n")
        print(f"    wrote {record.relative_to(REPO).as_posix()}")

    if not args.apply:
        print("\ndry run; pass --apply to write")
    return 0


if __name__ == "__main__":
    sys.exit(main())
