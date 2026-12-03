"""On-disk layout of a viewer dataset (viewer/public/data/<stem>/), shared by the viewer build scripts.

  index.json            meta and stats, chapter list, captions, services, NRCs, terms
  pages.json            PDF text layer, one entry per page, split into lines
  clauses/<root>.json   one file per top-level clause / annex: its nodes and their body blocks

English and Chinese live in the same records: build_iso_viewer_index.py writes the English fields,
build_iso_viewer_i18n.py adds the Chinese ones (titleZh, zh, state, hash, file, reviewed, captionsZh,
nameZh, defZh and index["zh"]) from the translation memory in viewer/i18n/<stem>/.

node["blocks"] lists the body blocks in source order; a block's position in that list is its index k
(the "#k" of translation keys). An entry is either a page marker {"page": N} or a content block
{"key": "10.2#3", "en": ...}. Text containing line breaks is stored as a list of lines.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DEFAULT_DIR = REPO / "viewer/public/data/ISO_14229-1-2020"

FORMAT = 1
BLOCK_SPLIT_RE = re.compile(r"\n\s*\n")
PAGE_MARK_RE = re.compile(r'<div class="pg" data-page="(\d+)"></div>')
ZH_FIELDS = ("titleZh", "zh", "state", "hash", "file", "reviewed", "captionsZh", "nameZh", "defZh")


def to_lines(s: str) -> str | list[str]:
    return s.split("\n") if "\n" in s else s


def to_text(v: str | list[str]) -> str:
    return "\n".join(v) if isinstance(v, list) else v


def page_marker(page: int) -> str:
    return f'<div class="pg" data-page="{page}"></div>'


def encode_blocks(nid: str, md: str) -> list[dict]:
    out: list[dict] = []
    for k, b in enumerate(BLOCK_SPLIT_RE.split(md)):
        m = PAGE_MARK_RE.fullmatch(b)
        out.append({"page": int(m.group(1))} if m else {"key": f"{nid}#{k}", "en": to_lines(b)})
    return out


def decode_block(entry: dict) -> str:
    return page_marker(entry["page"]) if "page" in entry else to_text(entry["en"])


def chapter_file(root: str) -> str:
    return "clauses/" + re.sub(r"[^\w.-]", "-", root) + ".json"


# --------------------------------------------------------------------------- JSON formatting

_INLINE_MAX = 100


def _fmt(v, ind: str) -> str:
    one = json.dumps(v, ensure_ascii=False)
    if not isinstance(v, (dict, list)) or not v:
        return one
    scalars = all(not isinstance(x, (dict, list)) for x in (v.values() if isinstance(v, dict) else v))
    if scalars and len(one) <= _INLINE_MAX:
        return one
    sub = ind + "  "
    if isinstance(v, dict):
        items = [f"{sub}{json.dumps(k, ensure_ascii=False)}: {_fmt(x, sub)}" for k, x in v.items()]
        return "{\n" + ",\n".join(items) + "\n" + ind + "}"
    return "[\n" + ",\n".join(sub + _fmt(x, sub) for x in v) + "\n" + ind + "]"


def dump(path: Path, obj) -> None:
    """Indented JSON; objects and lists of plain values stay on one line when short."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as fh:
        fh.write(_fmt(obj, "") + "\n")


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


# --------------------------------------------------------------------------- dataset


class Dataset:
    def __init__(self, index: dict, chapters: list[dict], pages: list[str]):
        self.index = index
        self.chapters = chapters  # [{"root": id, "nodes": [node, ...]}] in document order
        self.pages = pages

    @property
    def nodes(self) -> list[dict]:
        return [n for c in self.chapters for n in c["nodes"]]

    @staticmethod
    def read(directory: Path = DEFAULT_DIR) -> "Dataset":
        index = load(directory / "index.json")
        chapters = [load(directory / c["file"]) for c in index["chapters"]]
        pages = ["\n".join(p["lines"]) for p in load(directory / "pages.json")["pages"]]
        return Dataset(index, chapters, pages)

    def write(self, directory: Path = DEFAULT_DIR) -> None:
        files = []
        for c in self.chapters:
            rel = chapter_file(c["root"])
            files.append(rel)
            dump(directory / rel, c)
        self.index["chapters"] = [
            {"root": c["root"], "file": f, "nodes": len(c["nodes"])} for c, f in zip(self.chapters, files)
        ]
        dump(directory / "index.json", self.index)
        dump(directory / "pages.json", {"pages": [{"page": i + 1, "lines": p.split("\n")} for i, p in enumerate(self.pages)]})
        keep = {directory / f for f in files}
        for old in (directory / "clauses").glob("*.json"):
            if old not in keep:
                old.unlink()

    def strip_zh(self) -> None:
        def clean(obj):
            if isinstance(obj, dict):
                for k in ZH_FIELDS:
                    obj.pop(k, None)
                for v in obj.values():
                    clean(v)
            elif isinstance(obj, list):
                for v in obj:
                    clean(v)

        self.index.pop("zh", None)
        for key in ("captions", "nrcs", "terms"):
            clean(self.index.get(key, []))
        clean(self.chapters)
