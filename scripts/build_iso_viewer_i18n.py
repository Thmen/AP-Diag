"""Build the Chinese overlay for the ISO 14229-1 viewer (viewer/public/data/<stem>.zh.json).

Translation memory (hand-written, committed) lives in viewer/i18n/zh/:
  titles.tsv     generalized clause title => 中文模板
  captions.tsv   generalized table/figure title => 中文模板
  terms.tsv      term => 中文名 => 中文定义
  nrcs.tsv       code => 中文名
  (columns are separated by " => " or a TAB)
  blocks/*.md    body blocks:  "@@ <node>#<idx> <hash>" followed by the Chinese Markdown of that block
                 (a body of just "=" keeps the English source, e.g. pseudo code)

Generalized titles replace service names with <SVC>, "(10₁₆)" with (XX) and "#3" with #N;
templates use the same tokens and get the original values back in order.

Block keys/hashes come from the built English index, so a re-generated index marks changed blocks stale.

Usage:
  uv run --project scripts scripts/build_iso_viewer_i18n.py keys              # write missing title/caption keys
  uv run --project scripts scripts/build_iso_viewer_i18n.py export 8 10.2     # source blocks → viewer/i18n/zh/_src/
  uv run --project scripts scripts/build_iso_viewer_i18n.py build             # → viewer/public/data/<stem>.zh.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
INDEX = REPO / "viewer/public/data/ISO_14229-1-2020.json"
OUT = REPO / "viewer/public/data/ISO_14229-1-2020.zh.json"
TM = REPO / "viewer/i18n/zh"

SUB16 = "\u2081\u2086"
XREF_A_RE = re.compile(r'<a class="xref" data-ref="[^"]*">(.*?)</a>')


# --------------------------------------------------------------------------- blocks


def split_blocks(md: str) -> list[str]:
    return re.split(r"\n\s*\n", md)


def is_marker(block: str) -> bool:
    return block.startswith('<div class="pg"')


def source_text(block: str) -> str:
    return XREF_A_RE.sub(r"\1", block).strip()


def block_hash(block: str) -> str:
    return hashlib.sha1(source_text(block).encode("utf-8")).hexdigest()[:8]


def block_kind(block: str) -> str:
    s = source_text(block)
    if s.startswith("!["):
        return "image"
    if "<table" in s or s.startswith("|"):
        return "table"
    if re.fullmatch(r'<p class="caption"[^>]*>.*?</p>', s, flags=re.S):
        return "caption"
    return "text"


def subtree(nodes: dict, nid: str) -> list[str]:
    out = [nid]
    for c in nodes[nid]["children"]:
        out += subtree(nodes, c)
    return out


# --------------------------------------------------------------------------- generalized titles


def generalize(title: str, services: list[str]) -> tuple[str, list[tuple[str, str]]]:
    """Return (key, values) where values are (token, original) in order of appearance."""
    pattern = re.compile(
        r"(?P<XX>\([0-9A-F]{2,8}" + SUB16 + r"\))|(?P<N>#\s?\d+)|\b(?P<SVC>"
        + "|".join(sorted(services, key=len, reverse=True)) + r")\b"
    )
    values: list[tuple[str, str]] = []

    def rep(m: re.Match) -> str:
        tok = "XX" if m.group("XX") else "N" if m.group("N") else "SVC"
        values.append((tok, m.group(0)))
        return {"XX": "(XX)", "N": "#N", "SVC": "<SVC>"}[tok]

    return pattern.sub(rep, title), values


def specialize(template: str, values: list[tuple[str, str]]) -> str:
    queues = {k: [v for t, v in values if t == k] for k in ("XX", "N", "SVC")}

    def rep(m: re.Match) -> str:
        tok = {"(XX)": "XX", "#N": "N", "<SVC>": "SVC"}[m.group(0)]
        return queues[tok].pop(0) if queues[tok] else m.group(0)

    return re.sub(r"\(XX\)|#N|<SVC>", rep, template)


def read_tsv(path: Path, cols: int) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    if not path.exists():
        return out
    for ln in path.read_text(encoding="utf-8").splitlines():
        if not ln.strip() or ln.startswith("#"):
            continue
        parts = re.split(r"\t| => ", ln, maxsplit=cols - 1)
        parts += [""] * (cols - len(parts))
        out[parts[0]] = [p.strip() for p in parts[1:cols]]
    return out


# --------------------------------------------------------------------------- Chinese body post-processing


ZH_CAP_RE = re.compile(r"(表|图)\s?((?:[A-J]\.)?\d+)")
ZH_ANNEX_RE = re.compile(r"附录\s?([A-J])(?![.\d])")
ZH_CLAUSE_RE = re.compile(
    r"(见|参见|详见|按|按照|依据|根据|如|在|符合|于|和|与|及|或|至|、|（)\s?((?:\d{1,2}|[A-J])(?:\.\d{1,2}){1,5})(?![\d.]*\d)"
)


def needs_translation(block: str) -> bool:
    """Blocks without English prose (numbers, identifiers, hex) are reused as-is."""
    text = re.sub(r"<[^>]+>|!\[[^\]]*\]\([^)]*\)", " ", source_text(block))
    return len(re.findall(r"(?<![\w_])[a-z]{3,}(?![\w_])", text)) >= 2


def link_zh(text: str, nodes: dict, captions: dict) -> str:
    parts = re.split(r"(<[^>]+>|!\[[^\]]*\]\([^)]*\))", text)
    for i in range(0, len(parts), 2):
        s = parts[i]

        def cap(m):
            key = f"{'table' if m.group(1) == '表' else 'figure'}:{m.group(2)}"
            return f'<a class="xref" data-ref="{key}">{m.group(0)}</a>' if key in captions else m.group(0)

        s = ZH_CAP_RE.sub(cap, s)
        s = ZH_ANNEX_RE.sub(lambda m: f'<a class="xref" data-ref="node:{m.group(1)}">{m.group(0)}</a>' if m.group(1) in nodes else m.group(0), s)
        s = ZH_CLAUSE_RE.sub(
            lambda m: f'{m.group(1)}<a class="xref" data-ref="node:{m.group(2)}">{m.group(2)}</a>' if m.group(2) in nodes else m.group(0), s
        )
        parts[i] = s
    return "".join(parts)


HEADER_RE = re.compile(r"^@@ (\S+)(?: ([0-9a-f]{8})(?=\s|$))?(.*)$")
REVIEWED_RE = re.compile(r"\breviewed=(\S+)")


def read_block_tm(duplicates: list[str] | None = None) -> dict[str, tuple[str, str, str, str]]:
    """key → (hash, zh markdown, file, reviewed tag).

    Header: "@@ <node>#<idx> <hash> [reviewed=<who>@<YYYY-MM-DD>]". A key defined in several
    files keeps the last one (files are read in name order) and is reported in `duplicates`.
    """
    tm: dict[str, tuple[str, str, str, str]] = {}
    for f in sorted((TM / "blocks").glob("*.md")):
        cur_key, cur_hash, cur_rev, buf = None, "", "", []
        for ln in f.read_text(encoding="utf-8").splitlines() + ["@@ END"]:
            m = HEADER_RE.match(ln)
            if m:
                if cur_key:
                    if duplicates is not None and cur_key in tm:
                        duplicates.append(f"{cur_key} ({tm[cur_key][2]} / {f.name})")
                    tm[cur_key] = (cur_hash, "\n".join(buf).strip("\n"), f.name, cur_rev)
                rev = REVIEWED_RE.search(m.group(3) or "")
                cur_key = None if m.group(1) == "END" else m.group(1)
                cur_hash, cur_rev, buf = m.group(2) or "", rev.group(1) if rev else "", []
            elif cur_key:
                buf.append(ln)
    return tm


# --------------------------------------------------------------------------- commands


def load_index() -> dict:
    return json.loads(INDEX.read_text(encoding="utf-8"))


CAPTION_P_RE = re.compile(r'<p class="caption" id="([^"]+)">(?:Table|Figure)\s+[\w.]+\s+[—–-]\s*(.*?)</p>', re.S)


def all_captions(d: dict) -> dict[str, str]:
    """anchor id → English caption title, from the outline and from caption lines in the body."""
    out = {c["anchor"]: c["title"] for c in d["captions"]}
    for n in d["nodes"]:
        for anchor, title in CAPTION_P_RE.findall(n["md"]):
            out.setdefault(anchor, re.sub(r"\s+", " ", title).strip())
    return out


def cmd_keys(_args) -> int:
    d = load_index()
    services = [s["name"] for s in d["services"]]
    TM.mkdir(parents=True, exist_ok=True)
    for name, items in (("titles.tsv", [n["title"] for n in d["nodes"] if n["kind"] != "annex"] + [n["title"] for n in d["nodes"] if n["kind"] == "annex"]),
                        ("captions.tsv", list(all_captions(d).values()))):
        path = TM / name
        have = read_tsv(path, 2)
        keys = []
        for t in items:
            k, _ = generalize(t, services)
            if k not in have and k not in keys:
                keys.append(k)
        if keys:
            with path.open("a", encoding="utf-8") as fh:
                for k in keys:
                    fh.write(f"{k} => \n")
        print(f"{name}: {len(have)} translated keys, {len(keys)} new keys appended")
    return 0


def cmd_export(args) -> int:
    d = load_index()
    nodes = {n["id"]: n for n in d["nodes"]}
    tm = read_block_tm()
    out_dir = TM / "_src"
    out_dir.mkdir(parents=True, exist_ok=True)
    for root in args.nodes:
        lines = []
        for nid in subtree(nodes, root):
            n = nodes[nid]
            lines.append(f"### {nid} {n['title']}")
            for i, b in enumerate(split_blocks(n["md"])):
                if is_marker(b) or block_kind(b) in ("image", "caption"):
                    continue
                key = f"{nid}#{i}"
                h = block_hash(b)
                done = key in tm and tm[key][0] == h
                lines.append(f"@@ {key} {h} {block_kind(b)}{' (done)' if done else ''}\n{source_text(b)}\n")
        path = out_dir / f"{root.replace(':', '_')}.md"
        path.write_text("\n".join(lines), encoding="utf-8")
        print(f"wrote {path.relative_to(REPO).as_posix()}")
    return 0


def cmd_build(_args) -> int:
    d = load_index()
    nodes = {n["id"]: n for n in d["nodes"]}
    captions = {c["id"]: c for c in d["captions"]}
    services = [s["name"] for s in d["services"]]

    titles_tm = read_tsv(TM / "titles.tsv", 2)
    caps_tm = read_tsv(TM / "captions.tsv", 2)
    titles, captions_zh, missing_t, missing_c = {}, {}, 0, 0
    for n in d["nodes"]:
        k, vals = generalize(n["title"], services)
        zh = titles_tm.get(k, [""])[0]
        if zh:
            titles[n["id"]] = specialize(zh, vals)
        else:
            missing_t += 1
    for anchor, title in all_captions(d).items():
        k, vals = generalize(title, services)
        zh = caps_tm.get(k, [""])[0]
        if zh:
            captions_zh[anchor] = specialize(zh, vals)
        else:
            missing_c += 1

    terms = {k: {"name": v[0], "def": v[1]} for k, v in read_tsv(TM / "terms.tsv", 3).items() if v[0]}
    nrcs = {k: v[0] for k, v in read_tsv(TM / "nrcs.tsv", 2).items() if v[0]}

    duplicates: list[str] = []
    tm = read_block_tm(duplicates)
    files = sorted({v[2] for v in tm.values()})
    file_idx = {f: k for k, f in enumerate(files)}
    blocks: dict[str, dict[str, str]] = {}
    # Per content block: [source hash, TM file index (-1 = none), reviewed tag, state]
    # state: t = translated, s = same as source, u = untranslated, x = stale
    info: dict[str, dict[str, list]] = {}
    stale, unknown, translated, total, reviewed = [], [], 0, 0, 0
    for nid, n in nodes.items():
        for i, b in enumerate(split_blocks(n["md"])):
            if is_marker(b) or block_kind(b) in ("image", "caption"):
                continue
            total += 1
            key = f"{nid}#{i}"
            bh = block_hash(b)
            entry = tm.get(key)
            meta = [bh, file_idx[entry[2]] if entry else -1, entry[3] if entry else "", "u"]
            info.setdefault(nid, {})[str(i)] = meta
            if entry and entry[3]:
                reviewed += 1
            if not entry:
                if not needs_translation(b):
                    translated += 1
                    blocks.setdefault(nid, {})[str(i)] = b
                    meta[3] = "s"
                continue
            h, zh, _, _ = entry
            if h and h != bh:
                stale.append(key)
                meta[3] = "x"
                continue
            if zh.strip() == "=":
                blocks.setdefault(nid, {})[str(i)] = b
                translated += 1
                meta[3] = "s"
                continue
            meta[3] = "t"
            src = source_text(b)
            cap = re.match(r'(<p class="caption"[^>]*>.*?</p>)', src, flags=re.S)
            if cap and 'class="caption"' not in zh:
                zh = cap.group(1) + "\n" + zh
            blocks.setdefault(nid, {})[str(i)] = link_zh(zh, nodes, captions)
            translated += 1
    for key in tm:
        nid = key.split("#")[0]
        if nid not in nodes:
            unknown.append(key)

    data = {
        "source": d["meta"]["generated"],
        "titles": titles,
        "captions": captions_zh,
        "terms": terms,
        "nrcs": nrcs,
        "blocks": blocks,
        "files": files,
        "blockInfo": info,
        "stats": {
            "titles": len(titles), "titlesMissing": missing_t,
            "captions": len(captions_zh), "captionsMissing": missing_c,
            "blocks": translated, "blocksTotal": total, "stale": len(stale),
            "reviewed": reviewed, "duplicates": len(duplicates),
            "nodesWithBlocks": len(blocks),
        },
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT.relative_to(REPO).as_posix()} ({OUT.stat().st_size / 1e3:.0f} KB)")
    for k, v in data["stats"].items():
        print(f"  {k}: {v}")
    if stale:
        print(f"  stale blocks (source changed): {', '.join(stale[:30])}")
    if unknown:
        print(f"  unknown keys: {', '.join(unknown[:30])}")
    if duplicates:
        print(f"  duplicate keys (last file wins): {', '.join(duplicates[:30])}")
    return 0


def cmd_stamp(_args) -> int:
    """Add the current source hash to TM entries written without one."""
    d = load_index()
    nodes = {n["id"]: n for n in d["nodes"]}
    stamped = 0
    for f in sorted((TM / "blocks").glob("*.md")):
        lines = f.read_text(encoding="utf-8").splitlines()
        for k, ln in enumerate(lines):
            m = re.fullmatch(r"@@ (\S+)#(\d+)((?:\s+reviewed=\S+)?)\s*", ln)
            if not m or m.group(1) not in nodes:
                continue
            blocks = split_blocks(nodes[m.group(1)]["md"])
            idx = int(m.group(2))
            if idx < len(blocks):
                lines[k] = f"@@ {m.group(1)}#{idx} {block_hash(blocks[idx])}{m.group(3)}"
                stamped += 1
        f.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"stamped {stamped} entries")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("keys").set_defaults(fn=cmd_keys)
    p = sub.add_parser("export")
    p.add_argument("nodes", nargs="+")
    p.set_defaults(fn=cmd_export)
    sub.add_parser("build").set_defaults(fn=cmd_build)
    sub.add_parser("stamp").set_defaults(fn=cmd_stamp)
    args = ap.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
