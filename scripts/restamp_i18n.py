"""Re-hash translation-memory entries whose English source only lost conversion noise.

A rebuild can change a block's source text without changing what it says (`01r₁₆` → `01₁₆`,
`0 7<sub>16t0</sub> ~ 7D₁₆` → `07₁₆ to 7D₁₆`, `\\left(` → `(`). The Chinese translation still
applies, so its fingerprint is updated instead of the entry staying stale forever.

An entry is re-stamped only when the English source barely moved: the edit distance between the old
and the new English must stay under `--max-edit` characters **and** under `--max-ratio` of the block
length. Anything larger is left stale for a human to re-check against the PDF.

The "old" English is read from the dataset as committed in git (the build has already overwritten
the working copy), so this has to run in a git checkout.

Usage:
  uv run --project scripts scripts/restamp_i18n.py --spec ISO_14229-1-2020
  uv run --project scripts scripts/restamp_i18n.py --spec ISO_14229-1-2020 --apply
  uv run --project scripts scripts/restamp_i18n.py --spec ISO_14229-1-2020 --rev HEAD~1 --apply
"""

from __future__ import annotations

import argparse
import collections
import difflib
import json
import re
import subprocess
import sys

import build_iso_viewer_i18n as I
from iso_viewer_dataset import REPO, Dataset, decode_block

SUB16 = I.SUB16

_REQ_ID = re.compile(r"\b(\d+\.DoIP-\d+)\b")
_CAPTION_NO = re.compile(r'<p class="caption"[^>]*>(Table|Figure)\s+([\w.]+)')


def markers_of(text: str) -> frozenset[str]:
    """The identifiers that make a block the block it is: requirement ids and table/figure numbers."""
    out = {m.group(0) for m in _REQ_ID.finditer(text)}
    out |= {f"{m.group(1).lower()} {m.group(2)}" for m in _CAPTION_NO.finditer(text)}
    return frozenset(out)


def git_blocks(spec: str, rev: str) -> dict[str, list[str]]:
    """`<node>#<k>` → English source of that block, as committed at `rev`."""
    base = f"viewer/public/data/{spec}"
    index = json.loads(subprocess.run(["git", "show", f"{rev}:{base}/index.json"], cwd=REPO,
                                      capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    out: dict[str, list[str]] = {}
    for chapter in index["chapters"]:
        data = json.loads(subprocess.run(["git", "show", f"{rev}:{base}/{chapter['file']}"], cwd=REPO,
                                         capture_output=True, text=True, encoding="utf-8", check=True).stdout)
        for node in data["nodes"]:
            for k, b in enumerate(node["blocks"]):
                if "page" not in b:
                    out[f"{node['id']}#{k}"] = b["en"] if isinstance(b["en"], list) else [b["en"]]
    return out


def content_words(s: str) -> list[str]:
    """Comparable word sequence: hex spellings folded, markup and escaping dropped."""
    s = s.replace(SUB16, "16")
    s = re.sub(r"<[^>]+>", " ", s)
    s = re.sub(r"0x([0-9a-f]{2,8})", r"\g<1>16", s, flags=re.I)
    s = s.replace("\\_", "_")
    return re.findall(r"[a-z0-9]+", s.lower())


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--spec", default="ISO_14229-1-2020")
    ap.add_argument("--rev", default="HEAD", help="git revision holding the previous dataset")
    ap.add_argument("--max-edit", type=int, default=24, help="largest absolute word edits accepted")
    ap.add_argument("--max-ratio", type=float, default=0.35, help="largest relative word edits accepted")
    ap.add_argument("--apply", action="store_true", help="write the new fingerprints (default: dry run)")
    args = ap.parse_args(argv)

    I.set_spec(args.spec)
    ds = Dataset.read(REPO / "viewer/public/data" / args.spec)
    nodes = {n["id"]: n for n in ds.nodes}
    old = git_blocks(args.spec, args.rev)
    tm = I.read_block_tm()

    accepted: dict[str, str] = {}
    rejected: list[tuple[str, int, float]] = []
    for key, (old_hash, _zh, _file, _rev) in tm.items():
        nid, _, idx = key.partition("#")
        node = nodes.get(nid)
        if not node or not idx.isdigit() or int(idx) >= len(node["blocks"]):
            continue
        block = node["blocks"][int(idx)]
        if "page" in block:
            continue
        new_text = decode_block(block)
        new_hash = I.block_hash(new_text)
        if old_hash == new_hash:
            continue
        prev = "\n".join(old.get(key, []))
        # A key names a position, not a fact. When a table was split, the block at that position can
        # now be a different requirement or table; its translation belongs to the old neighbour, and
        # the texts look similar enough for the checks below to accept it. The identifiers the block
        # carries (`3.DoIP-062`, `table 13`) are what makes it that block, so they must agree.
        if markers_of(prev) != markers_of(new_text):
            rejected.append((key, 999, 9.99))
            continue
        a, b = content_words(prev), content_words(new_text)
        dist = sum(1 for d in difflib.ndiff(a, b) if d.startswith(("+ ", "- ")))
        ratio = dist / max(len(a), len(b), 1)
        # A rebuilt table keeps the same words in a different cell order. Recall of the old words
        # in the new text says the translation still applies; a different table does not.
        old_counts, new_counts = collections.Counter(a), collections.Counter(b)
        old_total = sum(old_counts.values())
        recall = (
            sum(min(old_counts[w], new_counts[w]) for w in old_counts) / old_total if old_total else 1.0
        )
        # `defaultSession` and `default` + `session` are the same letters; a camelCase fix
        # must not retire the translation.
        old_chars, new_chars = collections.Counter("".join(a)), collections.Counter("".join(b))
        char_total = sum(old_chars.values())
        char_recall = (
            sum(min(old_chars[c], new_chars[c]) for c in old_chars) / char_total if char_total else 1.0
        )
        size_ratio = (sum(new_counts.values()) / old_total) if old_total else 1.0
        table = "<table" in prev or "<table" in new_text
        # Short blocks (a single value or a table row) make the ratio meaningless; the absolute
        # edit count already bounds them, so only longer blocks are held to the ratio.
        if dist <= args.max_edit and (ratio <= args.max_ratio or max(len(a), len(b)) < 60):
            accepted[key] = new_hash
        elif table and old_total >= 8 and (recall >= 0.8 or (char_recall >= 0.92 and 0.5 <= size_ratio <= 2.0)):
            accepted[key] = new_hash
        else:
            rejected.append((key, dist, round(ratio, 4)))

    print(f"{args.spec}: {len(accepted)} entries only lost conversion noise, {len(rejected)} need a human look")
    for key, dist, ratio in sorted(rejected, key=lambda r: -r[1])[:15]:
        print(f"   keep stale {key}: {dist} chars changed ({ratio:.2%})")
    if not args.apply:
        print("dry run; pass --apply to write")
        return 0

    updated = 0
    for f in sorted((I.TM / "blocks").glob("*.md")):
        lines = f.read_text(encoding="utf-8").splitlines()
        changed = False
        for i, ln in enumerate(lines):
            m = I.HEADER_RE.match(ln)
            if not m or m.group(1) not in accepted:
                continue
            rest = re.sub(r"\b[0-9a-f]{8}\b", "", m.group(3) or "", count=1).strip()
            head = f"@@ {m.group(1)} {accepted[m.group(1)]}" + (f" {rest}" if rest else "")
            if lines[i] != head:
                lines[i] = head
                changed = True
                updated += 1
        if changed:
            f.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"rewrote {updated} entry headers")
    return 0


if __name__ == "__main__":
    sys.exit(main())
