"""Audit a viewer dataset (viewer/public/data/<id>/) against the source PDF.

The checks are heuristics: they point at passages worth a human look against the PDF; they do not
prove the dataset is right. All comparisons work on normalised text (case, spacing, dashes and the
`27₁₆` / `0x27` / `2716` spellings are folded) so conversion noise alone does not create findings.

  artifacts  leftover LaTeX / MinerU noise in body blocks
  captions   `Table N — …` / `Figure N — …` titles vs the PDF, in both directions
  figures    figure captions with no image, and images with no caption
  tables     ragged rows, cells cut mid-sentence, cells shorter than the PDF
  hex        byte values (`0x27`) present in the PDF page but missing from the dataset (and extra)
  prose      PDF prose lines that appear nowhere in the dataset (dropped content)
  xrefs      internal `Table N` / `Figure N` / `12.3` links that point at nothing
  zh         hex and number fidelity between each English block and its Chinese translation

Usage:
  uv run --project scripts scripts/audit_iso_viewer.py                    # ISO 14229-1, JSON to .tmp_audit/
  uv run --project scripts scripts/audit_iso_viewer.py ISO_13400-2-2019 --only artifacts,prose
"""

from __future__ import annotations

import argparse
import collections
import json
import re
import sys
from pathlib import Path

from iso_viewer_dataset import REPO, Dataset, decode_block

SPECS = {
    "ISO_14229-1-2020": REPO / "autosar/dm/iso/ISO 14229-1-2020.pdf",
    "ISO_13400-2-2019": REPO / "autosar/dm/iso/ISO 13400-2-2019.pdf",
}

SUB16 = "\u2081\u2086"
TAG_RE = re.compile(r"<[^>]+>")
IMG_RE = re.compile(r"!\[[^\]]*\]\(([^)]+)\)")
CAPTION_P_RE = re.compile(r'<p class="caption" id="([^"]+)">(Table|Figure)\s+([\w.]+)\s+[—–-]\s*([\s\S]*?)</p>')
TABLE_RE = re.compile(r"<table>[\s\S]*?</table>")
ROW_RE = re.compile(r"<tr>([\s\S]*?)</tr>")
CELL_RE = re.compile(r"<td([^>]*)>([\s\S]*?)</td>")
HEX_RE = re.compile(r"(?<![0-9A-Za-z])((?:[0-9A-F]{2}){1,4})(?:16|" + SUB16 + r")(?![0-9A-Za-z])")
PDF_CAPTION_RE = re.compile(r"^(Table|Figure)\s+((?:[A-J]\.)?\d+)\s+[—–-]\s*(.*)$")
XREF_RE = re.compile(r'<a class="xref" data-ref="([^"]+)">(.*?)</a>')

ARTIFACTS: dict[str, re.Pattern] = {
    "latex_dollar": re.compile(r"\$"),
    "latex_command": re.compile(r"\\[a-zA-Z]{2,}"),
    "latex_group": re.compile(r"_\{|\^\{|\}"),
    "escaped_underscore": re.compile(r"\\_"),
    "escaped_star": re.compile(r"\\\*"),
    "tilde": re.compile(r"~"),
    "hex_16t": re.compile(r"16t0?|t<sub>0</sub>"),
    "lesseq_left": re.compile(r"≤ft"),
    "array_left": re.compile(r"\barr(?:ay)?\b"),
    "stray_letter_hex": re.compile(r"[0-9A-F]{2}r(?:<sub>16</sub>|[^0-9A-Za-z])"),
    "double_dot": re.compile(r"\.\.(?!\.)"),
    "replacement_char": re.compile(r"[\ufffd\u0000]"),
    "html_entity_raw": re.compile(r"&(?:lt|gt|amp);"),
}

# A cell that ends on one of these is very likely cut off by the converter.
TRUNC_TAIL = re.compile(
    r"(?:\b(?:of|the|a|an|to|in|is|are|be|and|or|for|with|by|that|which|this|see|as|at|from|on|shall|can|may|not"
    r"|was|were|has|have|if|when|then|than|all|any|its|their|it|per|into|only|also|each|such|upon|without|within))"
    r"[.,;:]?$",
    re.I,
)


# --------------------------------------------------------------------------- text helpers


def flat(s: str) -> str:
    return re.sub(r"\s+", " ", TAG_RE.sub(" ", IMG_RE.sub(" ", s))).strip()


def norm(s: str) -> str:
    """Fold hex spellings and punctuation: `27₁₆`, `0x27` and `2716` all become `2716`."""
    s = s.replace(SUB16, "16")
    s = re.sub(r"0x([0-9a-f]{2,8})", r"\g<1>16", s, flags=re.I)
    return re.sub(r"[^a-z0-9]", "", s.lower())


def block_md(entry) -> str:
    return decode_block(entry)


def load(spec: str) -> tuple[Dataset, list[str]]:
    """Dataset plus the raw PDF page text (independent of the dataset's own pages.json)."""
    from pypdf import PdfReader

    ds = Dataset.read(REPO / "viewer/public/data" / spec)
    pdf = PdfReader(str(SPECS[spec]))
    pages = [(p.extract_text() or "").replace("\u00a0", " ") for p in pdf.pages]
    return ds, pages


def blocks_of(ds: Dataset):
    """Yield (node, index, markdown) for every content block, skipping page markers."""
    for n in ds.nodes:
        for k, b in enumerate(n["blocks"]):
            if "page" in b:
                continue
            yield n, k, block_md(b)


# --------------------------------------------------------------------------- checks


def check_artifacts(ds: Dataset) -> dict:
    hits: dict[str, list] = collections.defaultdict(list)
    for n, k, md in blocks_of(ds):
        for name, rx in ARTIFACTS.items():
            for m in rx.finditer(md):
                hits[name].append({"key": f"{n['id']}#{k}", "at": m.group(0)[:40], "ctx": flat(md[max(0, m.start() - 40) : m.end() + 40])[:120]})
    return {k: {"count": len(v), "samples": v[:8]} for k, v in sorted(hits.items())}


def check_captions(ds: Dataset, pages: list[str]) -> dict:
    ours: dict[str, str] = {}
    for n, k, md in blocks_of(ds):
        for m in CAPTION_P_RE.finditer(md):
            ours.setdefault(f"{m.group(2).lower()} {m.group(3)}", flat(m.group(4)))
    for c in ds.index.get("captions", []):
        ours.setdefault(f"{c['kind']} {c['num']}", c.get("title", ""))

    pdf: dict[str, tuple[int, str]] = {}
    for i, p in enumerate(pages, 1):
        for ln in p.splitlines():
            m = PDF_CAPTION_RE.match(ln.strip())
            if m:
                key = f"{m.group(1).lower()} {m.group(2)}"
                if key not in pdf:
                    pdf[key] = (i, m.group(3).strip())

    missing = [{"key": k, "page": v[0], "title": v[1]} for k, v in pdf.items() if k not in ours]
    extra = [{"key": k, "title": ours[k]} for k in ours if k not in pdf]
    # Titles wrap in the PDF, so ours must be a prefix of the PDF line it starts.
    mismatch = []
    for key, title in ours.items():
        if key not in pdf:
            continue
        a, b = norm(title), norm(pdf[key][1])
        if a and b and not (b.startswith(a) or a.startswith(b)):
            mismatch.append({"key": key, "dataset": title, "pdf": pdf[key][1], "page": pdf[key][0]})
    return {"pdf": len(pdf), "dataset": len(ours), "missing": missing, "extra": extra, "mismatch": mismatch}


def check_figures(ds: Dataset) -> dict:
    no_image, no_caption = [], []
    for n in ds.nodes:
        mds = [block_md(b) for b in n["blocks"] if "page" not in b]
        imgs = sum(len(IMG_RE.findall(m)) for m in mds)
        # A figure drawn as a timeline table keeps its content as text, which is as good as an image.
        tables = sum(m.count("<table>") for m in mds)
        figs = [m.group(3) for m in (CAPTION_P_RE.search(x) for x in mds) if m and m.group(2) == "Figure"]
        if figs and not imgs and not tables:
            no_image.append({"node": n["id"], "figures": figs, "page": n["page"]})
        if imgs and not figs:
            no_caption.append({"node": n["id"], "images": imgs, "page": n["page"]})
    return {"no_image": no_image, "no_caption": no_caption}


def check_tables(ds: Dataset, pages: list[str]) -> dict:
    page_norm = [norm(p) for p in pages]
    findings = []
    total = 0
    for n, k, md in blocks_of(ds):
        for tbl in TABLE_RE.findall(md):
            total += 1
            rows = ROW_RE.findall(tbl)
            if not rows:
                continue
            widths = [len(CELL_RE.findall(r)) for r in rows]
            cols = max(widths)
            ragged = [i for i, w in enumerate(widths) if w not in (1, cols)]
            trunc = []
            for i, r in enumerate(rows):
                for c in CELL_RE.findall(r):
                    text = flat(c[1])
                    if len(text) >= 30 and TRUNC_TAIL.search(text):
                        trunc.append({"row": i, "tail": text[-60:]})
            if ragged or trunc:
                findings.append({
                    "key": f"{n['id']}#{k}",
                    "page": n["page"],
                    "rows": len(rows),
                    "cols": cols,
                    "widths": sorted(collections.Counter(widths).items()),
                    "ragged": ragged[:10],
                    "truncated": trunc[:6],
                    "firstRow": [flat(c[1]) for c in CELL_RE.findall(rows[0])][:6],
                })
    return {"tables": total, "findings": findings}


def check_hex(ds: Dataset, pages: list[str]) -> dict:
    by_page: dict[int, list[str]] = collections.defaultdict(list)
    for n in ds.nodes:
        page = n["page"]
        for b in n["blocks"]:
            if "page" in b:
                page = b["page"]
            else:
                by_page[page].append(block_md(b))
    findings = []
    total_missing = total_extra = 0
    for i, p in enumerate(pages, 1):
        want = collections.Counter(m.group(1).upper() for m in HEX_RE.finditer(p))
        have = collections.Counter(m.group(1).upper() for m in HEX_RE.finditer(" ".join(by_page.get(i - 1, []) + by_page.get(i, []) + by_page.get(i + 1, []))))
        missing = {c: want[c] - have[c] for c in want if want[c] > have[c]}
        extra = {c: have[c] - want[c] for c in have if have[c] > want[c]}
        total_missing += sum(missing.values())
        total_extra += sum(extra.values())
        if missing or extra:
            findings.append({
                "page": i,
                "missing": dict(sorted(missing.items())[:12]),
                "extra": dict(sorted(extra.items())[:12]),
            })
    return {"missingTotal": total_missing, "extraTotal": total_extra, "findings": findings}


PROSE_MIN = 45


def check_prose(ds: Dataset, pages: list[str]) -> dict:
    """PDF prose lines (sentence-like, long) that are absent from the whole dataset."""
    body = [flat(block_md(b)) for n in ds.nodes for b in n["blocks"] if "page" not in b]
    whole = norm(" ".join(body) + " ".join(f"{n['num']} {n['title']}" for n in ds.nodes))
    findings = []
    for i, p in enumerate(pages, 1):
        lines = [ln.strip() for ln in p.splitlines()]
        buf = ""
        for ln in lines + [""]:
            if len(ln) >= PROSE_MIN and re.search(r"[a-z]{3,}\s+[a-z]{3,}", ln) and not re.match(r"^(Table|Figure)\s", ln):
                buf = f"{buf} {ln}".strip()
                continue
            if len(buf) >= PROSE_MIN:
                n = norm(buf)
                if n not in whole:
                    findings.append({"page": i, "chars": len(n), "text": buf[:220]})
            buf = ln if len(ln) >= PROSE_MIN and not re.match(r"^(Table|Figure)\s", ln) else ""
    return {"findings": findings}


def check_xrefs(ds: Dataset) -> dict:
    nodes = {n["id"] for n in ds.nodes}
    anchors = set()
    for n, k, md in blocks_of(ds):
        for m in CAPTION_P_RE.finditer(md):
            anchors.add(m.group(1))
    for c in ds.index.get("captions", []):
        anchors.add(c.get("anchor") or f"{'tbl' if c['kind'] == 'table' else 'fig'}-{c['num'].replace('.', '-')}")
    broken = collections.Counter()
    for n, k, md in blocks_of(ds):
        for ref, label in XREF_RE.findall(md):
            if ref.startswith("node:"):
                ok = ref[5:] in nodes
            else:
                kind, num = ref.split(":", 1)
                ok = f"{'tbl' if kind == 'table' else 'fig'}-{num.replace('.', '-')}" in anchors
            if not ok:
                broken[f"{ref} ({label})"] += 1
    return {"broken": dict(broken)}


def check_zh(ds: Dataset) -> dict:
    findings = []
    for n, k, md in blocks_of(ds):
        rec = n["blocks"][k]
        if "zh" not in rec or "state" not in rec or rec["state"] != "t":
            continue
        en_hex = collections.Counter(m.group(1).upper() for m in HEX_RE.finditer(md))
        zh_md = "\n".join(rec["zh"]) if isinstance(rec["zh"], list) else rec["zh"]
        zh_hex = collections.Counter(m.group(1).upper() for m in HEX_RE.finditer(zh_md))
        if en_hex != zh_hex:
            findings.append({
                "key": f"{n['id']}#{k}",
                "en": dict(sorted(en_hex.items())),
                "zh": dict(sorted(zh_hex.items())),
                "zhText": flat(zh_md)[:120],
            })
    return {"findings": findings}


CHECKS = {
    "artifacts": lambda ds, pages: check_artifacts(ds),
    "captions": check_captions,
    "figures": lambda ds, pages: check_figures(ds),
    "tables": check_tables,
    "hex": check_hex,
    "prose": check_prose,
    "xrefs": lambda ds, pages: check_xrefs(ds),
    "zh": lambda ds, pages: check_zh(ds),
}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("spec", nargs="?", default="ISO_14229-1-2020", choices=sorted(SPECS))
    ap.add_argument("--only", help=f"comma separated checks out of {','.join(CHECKS)}")
    ap.add_argument("--out", type=Path, default=REPO / ".tmp_audit", help="report directory")
    args = ap.parse_args(argv)

    wanted = [c.strip() for c in (args.only or ",".join(CHECKS)).split(",") if c.strip()]
    unknown = set(wanted) - set(CHECKS)
    if unknown:
        raise SystemExit(f"unknown checks: {', '.join(sorted(unknown))}")

    ds, pages = load(args.spec)
    report: dict = {"spec": args.spec, "pages": len(pages), "nodes": len(ds.nodes)}
    for name in wanted:
        report[name] = CHECKS[name](ds, pages)

    args.out.mkdir(parents=True, exist_ok=True)
    path = args.out / f"audit_{args.spec}.json"
    path.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"{args.spec}: {len(pages)} PDF pages, {len(ds.nodes)} nodes → {path.as_posix()}")
    if "artifacts" in report:
        print("  artifacts: " + ", ".join(f"{k}={v['count']}" for k, v in report["artifacts"].items() if v["count"]))
    if "captions" in report:
        c = report["captions"]
        print(f"  captions: pdf {c['pdf']} / dataset {c['dataset']}; missing {len(c['missing'])}, extra {len(c['extra'])}, title mismatch {len(c['mismatch'])}")
    if "figures" in report:
        f = report["figures"]
        print(f"  figures: {len(f['no_image'])} without image, {len(f['no_caption'])} images without caption")
    if "tables" in report:
        t = report["tables"]
        print(f"  tables: {t['tables']} tables, {len(t['findings'])} with ragged rows or cut cells")
    if "hex" in report:
        h = report["hex"]
        print(f"  hex: {h['missingTotal']} values missing, {h['extraTotal']} extra (page level)")
    if "prose" in report:
        print(f"  prose: {len(report['prose']['findings'])} PDF lines not found in the dataset")
    if "xrefs" in report:
        print(f"  xrefs: {len(report['xrefs']['broken'])} broken")
    if "zh" in report:
        print(f"  zh: {len(report['zh']['findings'])} blocks whose Chinese hex differs from the English")
    return 0


if __name__ == "__main__":
    sys.exit(main())

