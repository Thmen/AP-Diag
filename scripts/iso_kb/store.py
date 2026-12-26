"""Viewer datasets in memory: structured lookups and an FTS5 full-text index.

Public methods return JSON-ready dicts and raise KbError for anything the caller got wrong. Text comes
straight from the dataset (no rewriting, no summaries); the only changes are markup clean-up
(text.agent_text) and, by default, `XX₁₆` shown as `0xXX`.
"""

from __future__ import annotations

import logging
import re
import sqlite3
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import quote

from iso_viewer_dataset import FORMAT, Dataset, load, to_text

from . import context, issues
from .normalize import hex_display, index_terms, is_cjk, parse_code, parse_jumps, query_terms
from .text import CAPTION_RE, agent_text, plain_text, snippet, with_zh_captions, xrefs

log = logging.getLogger("iso_kb")

REPO = Path(__file__).resolve().parents[2]
DEFAULT_DATA = REPO / "viewer/public/data"
ALIASES = Path(__file__).with_name("service_aliases.tsv")

MAX_CHARS = 8000  # body text per get_clause page
MIN_CHARS = 500  # smallest maxChars a caller may ask for
MAX_CHARS_HARD = 40000  # ceiling for maxChars; matches MAX_BLOCK
MAX_BLOCK = 40000  # a single block longer than this is cut
SEARCH_LIMIT = 8
SEARCH_MAX = 20
TOC_MAX_DEPTH = 4
TOC_MAX_ENTRIES = 800
RELOAD_CHECK_S = 60.0

NOTE_AUTHORITY = "权威内容为英文原文（en）；中文（zh）是辅助译文，尚未人工审阅。"
NOTE_MACHINE = "正文来自 PDF 机器转换（MinerU）：表格合并单元格、公式和个别粘连词可能失真；有疑点时用 get_page_text 按页核对 PDF 文本层。"
NOTE_HEX = "十六进制按 0xXX 显示，原文写作 XX₁₆（参数 hex=sub16 保留原写法）。"
NOTE_HEURISTIC = "服务卡片由报文表启发式抽取，单元格可能粘连、缺字或错位；以所列页码处的 PDF 为准（get_page_text）。"
NOTE_ISSUES = ("knownIssues 是翻译审阅时登记的问题（viewer/i18n/<spec>/ISSUES.md）：类型“原文”= ISO 原文自身的笔误或矛盾，"
               "“转换”= 机器转换造成的失真；引用相关内容时请一并说明。")


class KbError(Exception):
    def __init__(self, code: str, message: str, status: int = 400, candidates: list[str] | None = None,
                 headers: dict[str, str] | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.candidates = candidates or []
        self.headers = headers or {}

    def as_dict(self) -> dict:
        d = {"code": self.code, "message": self.message}
        if self.candidates:
            d["candidates"] = self.candidates
        return d


@dataclass
class Block:
    key: str
    page: int
    en: str
    zh: str | None
    state: str | None
    captions_zh: dict[str, str]


@dataclass
class Node:
    id: str
    num: str
    title: str
    title_zh: str | None
    page: int
    kind: str
    parent: str | None
    children: list[str]
    blocks: list[Block] = field(default_factory=list)


class Spec:
    def __init__(self, entry: dict, ds: Dataset, issue_file: Path | None = None, aliases: dict[str, list[str]] | None = None):
        self.id: str = entry["id"]
        self.entry = entry
        self.meta: dict = ds.index["meta"]
        self.short: str = self.meta.get("short", self.id)
        self.zh_stats: dict = (ds.index.get("zh") or {}).get("stats", {})
        self.nodes: dict[str, Node] = {}
        for chapter in ds.chapters:
            for n in chapter["nodes"]:
                node = Node(
                    n["id"], n.get("num", n["id"]), n.get("title", ""), n.get("titleZh"), n.get("page") or 1,
                    n.get("kind", "clause"), n.get("parent"), list(n.get("children", [])),
                )
                page = node.page
                for b in n.get("blocks", []):
                    if "page" in b:
                        page = b["page"]
                        continue
                    if not to_text(b["en"]).strip():
                        continue
                    zh = b.get("zh")
                    node.blocks.append(
                        Block(b["key"], page, to_text(b["en"]), to_text(zh) if zh is not None else None,
                              b.get("state"), b.get("captionsZh") or {})
                    )
                self.nodes[node.id] = node
        self.roots = [n.id for n in self.nodes.values() if not n.parent]
        self.captions: dict[str, dict] = {c["id"]: c for c in ds.index.get("captions", [])}
        self._captions_from_blocks()
        self.services: dict[str, dict] = {s["sid"]: s for s in ds.index.get("services", [])}
        self.nrcs: list[dict] = ds.index.get("nrcs", [])
        self.nrc_by_code = {n["code"]: n for n in self.nrcs if not n.get("end")}
        self.terms: list[dict] = ds.index.get("terms", [])
        self.pages: list[str] = ds.pages
        self.image_dir = "/spec/" + "/".join(
            quote(p) for p in re.sub(r"^autosar/dm/", "", self.meta["markdown"]).split("/")[:-1]
        ) + "/images/"
        self.pdf_path = "/spec/" + "/".join(quote(p) for p in re.sub(r"^autosar/dm/", "", self.meta["pdf"]).split("/"))
        # Longest first, so 按标识符读数据 wins over 读数据.
        self.aliases = sorted(((a, sid) for sid, names in (aliases or {}).items() if sid in self.services for a in names),
                              key=lambda x: -len(x[0]))
        self.issue_source = f"viewer/i18n/{self.id}/ISSUES.md"
        self.issues: list[issues.Issue] = issues.load(issue_file) if issue_file else []
        self.issues_by_node: dict[str, list[issues.Issue]] = {}
        self.issues_by_caption: dict[str, list[issues.Issue]] = {}
        for it in self.issues:
            nodes = {self.captions[c]["node"] for c in it.captions if self.captions.get(c, {}).get("node")}
            for c in it.captions:
                self.issues_by_caption.setdefault(c, []).append(it)
            # The lead clause only when no table is named (`10.4 表 40` is about table 40, not all of 10.4);
            # deeper clause numbers in the text always count.
            for c in it.clauses:
                if not nodes or c.count(".") >= 2:
                    if (n := self.nearest(c)):
                        nodes.add(n)
            for n in nodes:
                self.issues_by_node.setdefault(n, []).append(it)

    def issues_for(self, node: str | None = None, caption: str | None = None, subtree: str | None = None) -> list[dict]:
        found: list[issues.Issue] = []
        if node:
            found += self.issues_by_node.get(node, [])
        if caption:
            found += self.issues_by_caption.get(caption, [])
        if subtree:
            for n, items in self.issues_by_node.items():
                if n == subtree or n.startswith(subtree + "."):
                    found += items
        seen, out = set(), []
        for it in sorted(found, key=lambda i: i.id):
            if it.id not in seen:
                seen.add(it.id)
                out.append(it.as_dict(self.issue_source))
        return out

    def _captions_from_blocks(self) -> None:
        """Captions that only exist in the Markdown (not in the PDF outline), as the reader does in data.ts."""
        anchors = {c["anchor"] for c in self.captions.values() if c.get("anchor")}
        for node in self.nodes.values():
            for b in node.blocks:
                for m in CAPTION_RE.finditer(b.en):
                    anchor, kind, num = m.group(1), m.group(3).lower(), m.group(4)
                    if anchor in anchors:
                        continue
                    anchors.add(anchor)
                    title = plain_text(re.sub(r"^(?:Table|Figure)\s+[\w.]+\s+[—–-]\s*", "", m.group(2)))
                    self.captions.setdefault(f"{kind}:{num}", {
                        "id": f"{kind}:{num}", "kind": kind, "num": num, "title": title,
                        "titleZh": b.captions_zh.get(anchor), "page": b.page, "node": node.id,
                        "anchor": anchor, "inMarkdown": True,
                    })

    def nearest(self, clause: str | None) -> str | None:
        """`3.3` (a term entry, not an outline node) -> `3`."""
        c = clause
        while c:
            if c in self.nodes:
                return c
            c = c.rsplit(".", 1)[0] if "." in c else None
        return None

    def path(self, node: Node) -> list[Node]:
        out = []
        p = node.parent
        while p and p in self.nodes:
            out.append(self.nodes[p])
            p = self.nodes[p].parent
        return out[::-1]


def _url(path: str) -> str:
    return context.current().base_url + path


def viewer_url(spec: Spec, node: str, anchor: str | None = None) -> str:
    h = f"/#/s/{quote(spec.id, safe='')}/n/{quote(node, safe='')}"
    return _url(h + (f"?a={quote(anchor, safe='')}" if anchor else ""))


def block_url(spec: Spec, key: str) -> str:
    """`10.4.1#3` -> the reader scrolled to that paragraph (anchor `blk-3`, see Reader.tsx)."""
    node, _, k = key.rpartition("#")
    return viewer_url(spec, node, f"blk-{k}")


def _hex_all(obj, mode: str):
    if isinstance(obj, str):
        return hex_display(obj, mode)
    if isinstance(obj, list):
        return [_hex_all(x, mode) for x in obj]
    if isinstance(obj, dict):
        return {k: _hex_all(v, mode) for k, v in obj.items()}
    return obj


def _check(value: str, allowed: tuple[str, ...], name: str) -> str:
    if value not in allowed:
        raise KbError("bad_argument", f"{name} 只能取 {' / '.join(allowed)}")
    return value


def load_aliases(path: Path = ALIASES) -> dict[str, dict[str, list[str]]]:
    """spec id -> SID -> Chinese aliases (service_aliases.tsv)."""
    out: dict[str, dict[str, list[str]]] = {}
    if not path.exists():
        return out
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        spec, sid, names = line.split("\t")
        out.setdefault(spec, {})[sid.upper()] = [n.strip() for n in names.split("、") if n.strip()]
    return out


class Store:
    def __init__(self, data_dir: Path | str = DEFAULT_DATA):
        self.data_dir = Path(data_dir)
        self.i18n_dir = self.data_dir.parents[1] / "i18n"  # viewer/public/data -> viewer/i18n
        self._lock = threading.RLock()
        self._checked = 0.0
        self.specs, self._db, self._stamp = self._load()

    # ------------------------------------------------------------------ loading

    def _fingerprint(self) -> tuple:
        files = [self.data_dir / "catalog.json", *sorted(self.data_dir.glob("*/index.json")),
                 *sorted(self.i18n_dir.glob("*/ISSUES.md")), ALIASES]
        return tuple((str(f), f.stat().st_mtime_ns) for f in files if f.exists())

    def _load(self):
        stamp = self._fingerprint()
        aliases = load_aliases()
        specs: dict[str, Spec] = {}
        for entry in load(self.data_dir / "catalog.json")["specs"]:
            ds = Dataset.read(self.data_dir / entry["id"])
            if ds.index.get("format") != FORMAT:
                raise RuntimeError(f"{entry['id']}: dataset format {ds.index.get('format')} != {FORMAT}; rebuild the viewer dataset")
            specs[entry["id"]] = Spec(entry, ds, self.i18n_dir / entry["id"] / "ISSUES.md", aliases.get(entry["id"]))
        db = sqlite3.connect(":memory:", check_same_thread=False)
        try:
            db.execute(
                "CREATE VIRTUAL TABLE fts USING fts5(spec UNINDEXED, node UNINDEXED, k UNINDEXED, "
                "title, path, en, zh, tokenize = 'unicode61 remove_diacritics 0')"
            )
        except sqlite3.OperationalError as e:
            raise RuntimeError(f"SQLite FTS5 unavailable: {e}") from e
        rows = []
        for spec in specs.values():
            for node in spec.nodes.values():
                title = index_terms(f"{node.num} {node.title} {node.title_zh or ''}")
                path = index_terms(" ".join(f"{p.title} {p.title_zh or ''}" for p in spec.path(node)))
                rows.append((spec.id, node.id, -1, title, path, "", ""))
                for k, b in enumerate(node.blocks):
                    zh = b.zh if b.zh is not None and b.state != "x" else ""
                    rows.append((spec.id, node.id, k, title, path, index_terms(plain_text(b.en)), index_terms(plain_text(zh))))
        db.executemany("INSERT INTO fts VALUES (?, ?, ?, ?, ?, ?, ?)", rows)
        db.commit()
        log.info("loaded %s (%d index rows)", ", ".join(specs), len(rows))
        return specs, db, stamp

    def refresh(self) -> None:
        """Reload when a dataset was rebuilt; checked at most once a minute, the old data stays on failure."""
        now = time.monotonic()
        if now - self._checked < RELOAD_CHECK_S:
            return
        with self._lock:
            self._checked = now
            try:
                if self._fingerprint() == self._stamp:
                    return
                self.specs, self._db, self._stamp = self._load()
            except Exception:
                log.exception("dataset reload failed; keeping the previous data")

    # ------------------------------------------------------------------ helpers

    def spec(self, name: str | None) -> Spec:
        self.refresh()
        if not name:
            raise KbError("bad_argument", "缺少 spec 参数", candidates=list(self.specs))
        squash = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
        key = {"uds": "14229", "doip": "13400"}.get(squash(name), squash(name))
        for sid in self.specs:
            if key == squash(sid):
                return self.specs[sid]
        hits = [sid for sid in self.specs if key and key in squash(sid)]
        if len(hits) == 1:
            return self.specs[hits[0]]
        raise KbError("unknown_spec", f"没有规范 {name!r}", 404, list(self.specs))

    def _head(self, spec: Spec) -> dict:
        return {"spec": spec.id, "specTitle": spec.short, "dataVersion": spec.meta.get("generated")}

    def _node(self, spec: Spec, raw: str) -> Node:
        q = re.sub(r"^(?:§|clause\s*|章节?\s*)", "", raw.strip(), flags=re.I)
        for cand in (q, q.upper(), q.lower()):
            if cand in spec.nodes:
                return spec.nodes[cand]
        parent = q.rsplit(".", 1)[0] if "." in q else None
        if parent and parent in spec.nodes:
            pnode = spec.nodes[parent]
            if not pnode.children:
                # The parent exists but has no subclauses. Some standards cross-reference a sub-number
                # they never define (ISO 13400-2 cites 12.5.1 / 12.5.2 while only 12.5 exists), so say
                # that plainly instead of returning an empty candidate list.
                raise KbError(
                    "not_found",
                    f"{spec.short} 只有章节 {parent}（{pnode.title}），未定义 {raw!r}；"
                    f"规范正文可能引用了该子号但未给出小节（原文交叉引用不一致）",
                    404, [f"{parent} {pnode.title}"],
                )
            pool = pnode.children
        else:
            pool = spec.roots
        raise KbError("not_found", f"{spec.short} 没有章节 {raw!r}", 404,
                      [f"{c} {spec.nodes[c].title}" for c in pool[:15]])

    def _ref(self, spec: Spec, ref: str) -> dict | None:
        kind, _, val = ref.partition(":")
        if kind == "node" and val in spec.nodes:
            n = spec.nodes[val]
            return {"ref": ref, "label": f"{n.num} {n.title}".strip(), "clause": n.id, "page": n.page}
        c = spec.captions.get(ref)
        if c:
            word = "Table" if c["kind"] == "table" else "Figure"
            return {"ref": ref, "label": f"{word} {c['num']} — {c['title']}", "clause": c.get("node"), "page": c.get("page")}
        return None

    def _render(self, spec: Spec, b: Block, lang: str, hex_mode: str) -> dict:
        d: dict = {"key": b.key, "page": b.page, "viewerUrl": block_url(spec, b.key)}
        en = agent_text(b.en, _url(spec.image_dir), hex_mode)
        zh = None
        state = b.state
        if b.zh is not None and b.state != "x":
            zh = agent_text(b.zh, _url(spec.image_dir), hex_mode)
        elif b.captions_zh:
            zh = agent_text(with_zh_captions(b.en, b.captions_zh), _url(spec.image_dir), hex_mode)
            state = "caption"
        if lang in ("en", "both") or zh is None:
            d["en"] = en
        if lang in ("zh", "both") and zh is not None:
            d["zh"] = zh
        if lang != "en":
            d["zhState"] = state if zh is not None else "missing"
        for f in ("en", "zh"):
            if f in d and len(d[f]) > MAX_BLOCK:
                d[f] = d[f][:MAX_BLOCK]
                d["truncated"] = True
        return d

    def _notes(self, hex_mode: str, *extra: str) -> list[str]:
        out = [NOTE_AUTHORITY, NOTE_MACHINE, *extra]
        if hex_mode == "0x":
            out.append(NOTE_HEX)
        return out

    # A table split point: the `<tr>` boundaries, so a page never cuts a row in half.
    _TR_RE = re.compile(r"<tr\b.*?</tr>", re.S | re.I)

    def _render_block_paged(self, spec: Spec, b: Block, lang: str, hex_mode: str, max_chars: int,
                            start_row: int) -> tuple[dict, int, int | None]:
        """Render a block that is too long for one page, slicing its table by `<tr>` rows.

        Returns (block_dict, rows_consumed_this_page, next_row_or_None). When the block is not a table
        with enough rows to split, it is returned whole with rows_consumed == 0 and next_row None.
        """
        whole = self._render(spec, b, lang, hex_mode)
        if len(whole.get("en", "")) + len(whole.get("zh", "")) <= max_chars:
            return whole, 0, None

        rows = list(self._TR_RE.finditer(b.en))
        if len(rows) < 2:
            return whole, 0, None  # nothing sensible to split on

        # Everything before the first <tr> (caption paragraph) is the preamble of every page.
        head = b.en[: rows[0].start()]
        # Leave room for the closing </table>, the newline join, and the fact that _render rewrites
        # markup (so the rendered length differs slightly from the source length).
        reserve = max(96, len(head) // 4)
        budget = max_chars - len(head) - reserve
        if budget <= 0:
            return whole, 0, None

        picked, size = [], 0
        for m in rows[start_row:]:
            seg = m.group(0)
            if picked and size + len(seg) > budget:
                break
            picked.append(seg)
            size += len(seg)
        if not picked:
            return whole, 0, None

        consumed_to = start_row + len(picked)
        more = consumed_to < len(rows)
        text = head + "\n" + "\n".join(picked) + ("\n</table>" if more else "</table>")

        # Reuse the normal renderer on a synthetic block so markup clean-up stays identical.
        def render(rows_picked: list[str], upto: int) -> dict:
            more_ = upto < len(rows)
            body = head + "\n" + "\n".join(rows_picked) + ("\n</table>" if more_ else "</table>")
            out = self._render(spec, Block(b.key, b.page, body, None, None, {}), "en", hex_mode)
            out["rowSlice"] = {"from": start_row, "to": upto, "total": len(rows)}
            return out

        d = render(picked, consumed_to)
        # Rendering rewrites markup, so the result can differ slightly in length. Drop trailing rows
        # until it fits — but never below one row: a single row over budget is returned whole and
        # flagged, the same rule the block level uses.
        while len(d.get("en", "")) > max_chars and len(picked) > 1:
            picked.pop()
            consumed_to -= 1
            more = consumed_to < len(rows)
            d = render(picked, consumed_to)
        if len(picked) == 1 and len(d.get("en", "")) > max_chars:
            d["oversized"] = True
        return d, len(picked), (consumed_to if more else None)

    @staticmethod
    def _with_issues(result: dict, found: list[dict]) -> dict:
        if found:
            result["knownIssues"] = found
            result["notes"].append(NOTE_ISSUES)
        return result

    # ------------------------------------------------------------------ queries

    def list_specs(self) -> dict:
        self.refresh()
        out = []
        for s in self.specs.values():
            blocks = sum(len(n.blocks) for n in s.nodes.values())
            out.append({
                "spec": s.id, "short": s.short, "title": s.meta.get("title"), "subtitle": s.entry.get("subtitle"),
                "pageCount": s.meta.get("pageCount"), "dataVersion": s.meta.get("generated"),
                "clauses": len(s.nodes), "blocks": blocks, "tables": sum(1 for c in s.captions.values() if c["kind"] == "table"),
                "figures": sum(1 for c in s.captions.values() if c["kind"] == "figure"),
                "services": len(s.services), "nrcs": len(s.nrc_by_code), "terms": len(s.terms),
                "zh": {"blocksTranslated": s.zh_stats.get("blocks"), "blocksTotal": s.zh_stats.get("blocksTotal"),
                       "reviewed": s.zh_stats.get("reviewed", 0)},
                "viewerUrl": _url(f"/#/s/{quote(s.id, safe='')}"),
            })
        return {"specs": out, "notes": [NOTE_AUTHORITY]}

    def toc(self, spec_name: str, clause: str | None = None, depth: int = 2) -> dict:
        spec = self.spec(spec_name)
        if not 1 <= depth <= TOC_MAX_DEPTH:
            raise KbError("bad_argument", f"depth 取 1–{TOC_MAX_DEPTH}")
        start = [self._node(spec, clause).id] if clause else spec.roots
        entries: list[dict] = []
        truncated = False

        def walk(nid: str, level: int) -> None:
            nonlocal truncated
            if len(entries) >= TOC_MAX_ENTRIES:
                truncated = True
                return
            n = spec.nodes[nid]
            entries.append({"clause": n.id, "num": n.num, "title": n.title, "titleZh": n.title_zh,
                            "page": n.page, "level": level, "children": len(n.children)})
            if level < depth:
                for c in n.children:
                    walk(c, level + 1)

        for nid in start:
            walk(nid, 1)
        return {**self._head(spec), "root": clause, "depth": depth, "entries": entries, "truncated": truncated}

    def clause(self, spec_name: str, clause: str, lang: str = "en", offset: int = 0, hex_mode: str = "0x",
               max_chars: int = MAX_CHARS, row_offset: int = 0) -> dict:
        """Body text of one clause, paginated.

        `max_chars` caps the returned text per page. A single block can exceed it (some tables are one
        huge HTML block); when that happens the block is split by `<tr>` rows so it still fits: the first
        slice is returned with `next.rowOffset`, and the caller passes `row_offset` to continue. Only a
        single row longer than the budget is returned whole (flagged `oversized`), because a truncated
        table row is worse than a long one. `notes` points at `get_table` for the table as a whole.
        """
        _check(lang, ("en", "zh", "both"), "lang")
        _check(hex_mode, ("0x", "sub16"), "hex")
        if not MIN_CHARS <= max_chars <= MAX_CHARS_HARD:
            raise KbError("bad_argument", f"maxChars 取 {MIN_CHARS}–{MAX_CHARS_HARD}")
        if row_offset < 0:
            raise KbError("bad_argument", "rowOffset 不能为负")
        spec = self.spec(spec_name)
        node = self._node(spec, clause)
        total = len(node.blocks)
        if offset < 0 or (offset >= total and total):
            raise KbError("bad_argument", f"offset 超出范围（本节共 {total} 块）")
        out, size, i = [], 0, offset
        oversized: list[str] = []
        next_row: dict | None = None
        while i < total:
            blk = node.blocks[i]
            if i == offset and row_offset:
                # Resuming inside a long table block: skip the rows already delivered.
                d, consumed, pending = self._render_block_paged(spec, blk, lang, hex_mode, max_chars, row_offset)
                if pending is not None:
                    next_row = {"offset": i, "rowOffset": pending}
                n = len(d.get("en", "")) + len(d.get("zh", ""))
            else:
                d = self._render(spec, blk, lang, hex_mode)
                n = len(d.get("en", "")) + len(d.get("zh", ""))
                if n > max_chars:
                    d, consumed, pending = self._render_block_paged(spec, blk, lang, hex_mode, max_chars, 0)
                    n = len(d.get("en", "")) + len(d.get("zh", ""))
                    if pending is not None:
                        next_row = {"offset": i, "rowOffset": pending}
                    if consumed == 0:
                        oversized.append(d["key"])
                        d["oversized"] = True
                    if out:
                        # A sliced table must not share a page with earlier blocks: its rowOffset
                        # points into this block, and a caller that re-reads this page would get the
                        # earlier blocks again. End the page here and resume at this block.
                        break
            if out and size + n > max_chars:
                break
            out.append(d)
            size += n
            i += 1
            if next_row is not None:
                break
        refs: list[dict] = []
        for b in node.blocks[offset:i]:
            for r in xrefs(b.en):
                if (x := self._ref(spec, r)) and x not in refs:
                    refs.append(x)
        notes = self._notes(hex_mode)
        if not total and node.children:
            notes.insert(0, "本节没有直接正文，内容在 children 所列子章节中。")
        if next_row is not None:
            notes.insert(0, f"本节含超长表格，已按行切分；用 rowOffset={next_row['rowOffset']} "
                            f"（配合 offset={next_row['offset']}）继续读后续行，或用 get_table 取整张表。")
        if any(b.get("oversized") for b in out):
            keys = [b["key"] for b in out if b.get("oversized")]
            tables = [b.key for b in node.blocks[offset:i] if "table" in b.en.lower()]
            hint = "；该块含表格，可用 get_table 按表号取" if tables else ""
            notes.insert(0, f"块 {', '.join(keys)} 的单行就超过 maxChars（{max_chars}），仍整行返回{hint}。")
        nxt = {"offset": i} if i < total else None
        if next_row is not None:
            nxt = next_row
        return self._with_issues({
            **self._head(spec),
            "clause": {"id": node.id, "num": node.num, "title": node.title, "titleZh": node.title_zh,
                       "page": node.page, "kind": node.kind},
            "path": [{"clause": p.id, "title": p.title} for p in spec.path(node)],
            "children": [{"clause": c, "title": spec.nodes[c].title, "page": spec.nodes[c].page} for c in node.children],
            "offset": offset, "totalBlocks": total, "blocks": out,
            "maxChars": max_chars, "rowOffset": row_offset,
            "next": nxt,
            "xrefs": refs, "viewerUrl": viewer_url(spec, node.id), "notes": notes,
        }, spec.issues_for(node=node.id))

    # ------------------------------------------------------------------ search

    def _jumps(self, spec: Spec, q: str) -> list[dict]:
        out: list[dict] = []
        head = {"spec": spec.id}
        for j in parse_jumps(q):
            if j.kind == "hex":
                svc = spec.services.get(j.value)
                if svc and j.qualifier != "nrc":
                    out.append({**head, "kind": "service", "label": f"{svc['name']} (SID 0x{svc['sid']})",
                                "clause": svc["node"], "page": svc.get("page"), "tool": "get_service",
                                "viewerUrl": viewer_url(spec, svc["node"])})
                nrc = self._nrc(spec, j.value) if spec.nrcs else None
                if nrc and j.qualifier != "sid":
                    out.append(self._nrc_jump(spec, j.value, nrc))
            elif j.kind == "clause":
                n = next((spec.nodes[c] for c in (j.value, j.value.upper()) if c in spec.nodes), None)
                if n:
                    out.append({**head, "kind": "clause", "label": f"{n.num} {n.title}", "clause": n.id,
                                "page": n.page, "tool": "get_clause", "viewerUrl": viewer_url(spec, n.id)})
            elif j.kind == "caption":
                c = spec.captions.get(f"{j.qualifier}:{j.value}")
                if c:
                    word = "Table" if c["kind"] == "table" else "Figure"
                    out.append({**head, "kind": c["kind"], "label": f"{word} {c['num']} — {c['title']}",
                                "clause": c.get("node"), "page": c.get("page"), "tool": "get_table",
                                "viewerUrl": viewer_url(spec, c["node"], c.get("anchor") if c.get("inMarkdown") else None)})
            elif j.kind == "page":
                p = int(j.value)
                if 1 <= p <= len(spec.pages):
                    out.append({**head, "kind": "page", "label": f"PDF 第 {p} 页", "page": p, "tool": "get_page_text"})
        low = q.strip().lower()
        words = set(query_terms(q))
        svc_jump = lambda s: {**head, "kind": "service", "label": f"{s['name']} (SID 0x{s['sid']})", "clause": s["node"],
                              "page": s.get("page"), "tool": "get_service", "viewerUrl": viewer_url(spec, s["node"])}
        for alias, sid in spec.aliases:
            if alias in q:
                out.append(svc_jump(spec.services[sid]))
        if len(low) >= 3:
            for s in spec.services.values():
                # `secur` → SecurityAccess; `ReadDataByIdentifier request message` → ReadDataByIdentifier
                if low in s["name"].lower() or s["name"].lower() in words:
                    out.append(svc_jump(s))
            for n in spec.nrcs:
                if not n.get("end") and (low in n["name"].lower() or n.get("mnemonic", "").lower() == low):
                    out.append(self._nrc_jump(spec, n["code"], n))
        if is_cjk(low) and len(low) >= 2:
            for n in spec.nrcs:
                if not n.get("end") and low in (n.get("nameZh") or ""):
                    out.append(self._nrc_jump(spec, n["code"], n))
        if len(low) >= 3:
            for t in spec.terms:
                if low in (t["term"].lower(), (t.get("nameZh") or "").lower(), *(a.lower() for a in t.get("alias", []))):
                    out.append({**head, "kind": t.get("kind", "term"), "label": t["term"], "clause": t.get("ref"), "tool": "get_term"})
        seen, uniq = set(), []
        for o in out:
            k = (o["kind"], o["label"])
            if k not in seen:
                seen.add(k)
                uniq.append(o)
        return uniq[:8]

    def _nrc_jump(self, spec: Spec, code: str, nrc: dict) -> dict:
        table = self._nrc_table(spec)
        return {"spec": spec.id, "kind": "nrc", "label": f"NRC 0x{code} {nrc['name']}", "tool": "get_nrc",
                "clause": table.get("node") if table else None, "page": table.get("page") if table else None}

    @staticmethod
    def _nrc_table(spec: Spec) -> dict | None:
        return next((c for c in spec.captions.values() if c["kind"] == "table" and "Negative Response Code" in c["title"]), None)

    @staticmethod
    def _fts_expr(terms: list[str], op: str) -> str:
        parts = []
        for t in terms:
            prefix = len(t) >= 3 and not t.startswith("0x") and not is_cjk(t)
            parts.append('"' + t.replace('"', "") + '"' + ("*" if prefix else ""))
        return f" {op} ".join(parts)

    def _fts(self, terms: list[str], specs: list[Spec], want: int) -> tuple[list[tuple[str, str, list[int]]], bool]:
        if not terms:
            return [], True
        where = " AND spec IN (%s)" % ",".join("?" * len(specs))
        # Column weights: title 4, ancestor titles 0.6, body 1 (en and zh).
        sql = ("SELECT spec, node, k FROM fts WHERE fts MATCH ?" + where +
               " ORDER BY bm25(fts, 0, 0, 0, 4.0, 0.6, 1.0, 1.0) LIMIT 400")
        for op, matched_all in (("AND", True), ("OR", False)):
            if op == "OR" and len(terms) < 2:
                break
            with self._lock:
                try:
                    rows = self._db.execute(sql, [self._fts_expr(terms, op), *(s.id for s in specs)]).fetchall()
                except sqlite3.OperationalError as e:
                    raise KbError("bad_query", f"无法解析查询：{e}") from e
            grouped: dict[tuple[str, str], list[int]] = {}
            for sid, nid, k in rows:
                if (sid, nid) not in grouped and len(grouped) >= want:
                    continue
                ks = grouped.setdefault((sid, nid), [])
                if k >= 0 and len(ks) < 5:
                    ks.append(k)
            if grouped:
                return [(sid, nid, ks) for (sid, nid), ks in grouped.items()], matched_all
        return [], True

    def search(self, q: str, spec: str | None = None, lang: str | None = None, limit: int = SEARCH_LIMIT, hex_mode: str = "0x") -> dict:
        """lang only picks the snippet language; by default Chinese for a Chinese query."""
        q = (q or "").strip()
        lang = lang or ("zh" if is_cjk(q) else "en")
        _check(lang, ("en", "zh", "both"), "lang")
        _check(hex_mode, ("0x", "sub16"), "hex")
        if len(q) < 2 or len(q) > 200:
            raise KbError("bad_query", "查询长度需在 2–200 个字符之间")
        if not 1 <= limit <= SEARCH_MAX:
            raise KbError("bad_argument", f"limit 取 1–{SEARCH_MAX}")
        self.refresh()
        specs = [self.spec(spec)] if spec else list(self.specs.values())
        jumps = [j for s in specs for j in self._jumps(s, q)]
        terms = query_terms(q)
        found, matched_all = self._fts(terms, specs, limit)
        # Chinese service aliases never occur in the text (the translation keeps English service names): also search
        # with the English name and put those hits first; the aliases are specific, the query as typed is kept as backup.
        rewritten = q
        for s in specs:
            for alias, sid in s.aliases:
                if alias in rewritten:
                    rewritten = rewritten.replace(alias, f" {s.services[sid]['name']} ")
        if rewritten != q:
            alt, alt_all = self._fts(query_terms(rewritten), specs, limit)
            first, second = (alt, found) if alt else (found, alt)
            seen = {(a, b) for a, b, _ in first}
            found = (first + [x for x in second if (x[0], x[1]) not in seen])[:limit]
            matched_all = matched_all or alt_all
            terms = terms + [t for t in query_terms(rewritten) if t not in terms]
        words = [w for w in q.split() if w]
        marks = [w for w in words if is_cjk(w)] + [t for t in terms if not is_cjk(t)] + [t for t in terms if is_cjk(t)]
        if hex_mode == "sub16":
            marks = [m[2:].upper() + "\u2081\u2086" if m.startswith("0x") else m for m in marks]
        hits = []
        for sid, nid, ks in found:
            s = self.specs[sid]
            n = s.nodes[nid]
            b = n.blocks[ks[0]] if ks else (n.blocks[0] if n.blocks else None)
            en = hex_display(plain_text(b.en), hex_mode) if b else ""
            zh = hex_display(plain_text(b.zh), hex_mode) if b and b.zh and b.state != "x" else ""
            use_zh = bool(zh) and (lang == "zh" or (lang == "both" and not any(m.lower() in en.lower() for m in marks)))
            hit = {
                "spec": sid, "clause": n.id, "num": n.num, "title": n.title, "titleZh": n.title_zh,
                "page": b.page if b else n.page, "keys": [n.blocks[k].key for k in ks],
                "snippet": snippet(zh if use_zh else en, marks), "snippetLang": "zh" if use_zh else "en",
                "viewerUrl": block_url(s, b.key) if b else viewer_url(s, n.id),
                # Cost hint: how much a get_clause on this section will return, so the caller can
                # budget its daily quota instead of discovering an oversized clause after the fact.
                "size": {
                    "blocks": len(n.blocks),
                    "chars": sum(len(x.en) for x in n.blocks),
                    "pages": max(1, -(-sum(len(x.en) for x in n.blocks) // MAX_CHARS)),
                    "hasTable": any("<table" in x.en.lower() for x in n.blocks),
                },
            }
            if issue_ids := [i["id"] for i in s.issues_for(node=n.id)]:
                hit["knownIssues"] = issue_ids
            hits.append(hit)
        notes = ["命中片段只是定位用；引用前用 get_clause 取完整原文。"]
        if not matched_all:
            notes.insert(0, "没有同时包含全部检索词的段落，以下为包含部分检索词的结果。")
        if any("knownIssues" in h for h in hits):
            notes.append("hits[].knownIssues 是该节登记的原文疑点 / 转换问题编号，get_clause 会返回详情。")
        out = {"query": q, "specs": [s.id for s in specs], "jumps": jumps, "hits": hits,
               "matchedAllTerms": matched_all, "notes": notes}
        if rewritten != q:
            out["rewrittenQuery"] = re.sub(r"\s+", " ", rewritten).strip()
        return out

    # ------------------------------------------------------------------ services / NRCs / terms

    def _need(self, spec: Spec, what: str) -> None:
        if (what == "services" and not spec.services) or (what == "nrcs" and not spec.nrcs):
            have = [s.short for s in self.specs.values() if (s.services if what == "services" else s.nrcs)]
            raise KbError("not_available", f"{spec.short} 没有抽取{'服务表' if what == 'services' else ' NRC 表'}；可用：{', '.join(have)}", 404)

    def _nrc(self, spec: Spec, code: str) -> dict | None:
        if code in spec.nrc_by_code:
            return spec.nrc_by_code[code]
        for n in spec.nrcs:
            if n.get("end") and n["code"] <= code <= n["end"]:
                return n
        return None

    def _caption_page(self, spec: Spec, cap_id: str | None) -> int | None:
        c = spec.captions.get(cap_id or "")
        return c.get("page") if c else None

    def service(self, spec_name: str, sid: str, hex_mode: str = "0x") -> dict:
        _check(hex_mode, ("0x", "sub16"), "hex")
        spec = self.spec(spec_name)
        self._need(spec, "services")
        code = parse_code(sid)
        svc = spec.services.get(code or "")
        if not svc:
            raise KbError("not_found", f"{spec.short} 没有 SID {sid!r}", 404,
                          [f"0x{s['sid']} {s['name']}" for s in spec.services.values()])
        nrc_names = []
        for c in svc.get("nrcs", []):
            n = self._nrc(spec, c)
            nrc_names.append({"code": f"0x{c}", "name": n["name"] if n else None, "mnemonic": n.get("mnemonic") if n else None})

        def tables(rows: list[dict]) -> list[dict]:
            out = []
            for t in rows:
                cap = spec.captions.get(t.get("table") or "")
                out.append({"caption": t.get("caption"), "clause": t.get("node"),
                            "page": cap.get("page") if cap else None, "rows": t.get("rows", []), "notes": t.get("notes", [])})
            return out

        result = {
            **self._head(spec),
            "sid": f"0x{svc['sid']}", "name": svc["name"],
            "responseSid": f"0x{svc['rsid']}" if svc.get("rsid") else None,
            "clause": svc["node"], "title": spec.nodes[svc["node"]].title if svc["node"] in spec.nodes else None,
            "page": svc.get("page"),
            "functionalUnit": {"clause": svc.get("unit"), "title": svc.get("unitTitle")},
            "sessions": svc.get("sessions"),
            "subfunctionClause": svc.get("subfunctionNode"),
            "subfunctions": [
                {"code": f"0x{s['code']}", "end": f"0x{s['end']}" if s.get("end") else None, "name": s.get("name"),
                 "mnemonic": s.get("mnemonic"), "cvt": s.get("cvt"), "codes": s.get("codes")}
                for s in svc.get("subfunctions") or []
            ],
            "nrcs": nrc_names,
            "requests": tables(svc.get("requests") or []),
            "responses": tables(svc.get("responses") or []),
            "viewerUrl": viewer_url(spec, svc["node"]),
            "notes": self._notes(hex_mode, NOTE_HEURISTIC),
        }
        return _hex_all(self._with_issues(result, spec.issues_for(subtree=svc["node"])), hex_mode)

    def nrc(self, spec_name: str, code: str, hex_mode: str = "0x") -> dict:
        _check(hex_mode, ("0x", "sub16"), "hex")
        spec = self.spec(spec_name)
        self._need(spec, "nrcs")
        c = parse_code(code)
        n = self._nrc(spec, c or "")
        if not n:
            raise KbError("not_found", f"{spec.short} 没有 NRC {code!r}", 404)
        services = sorted(set(n.get("services", [])) | {s["sid"] for s in spec.services.values() if c in s.get("nrcs", [])})
        table = self._nrc_table(spec)
        result = {
            **self._head(spec),
            "code": f"0x{c}", "range": f"0x{n['code']}–0x{n['end']}" if n.get("end") else None,
            "name": n["name"], "nameZh": n.get("nameZh"), "mnemonic": n.get("mnemonic"), "description": n.get("desc"),
            "services": [{"sid": f"0x{s}", "name": spec.services[s]["name"] if s in spec.services else None} for s in services],
            "source": {"table": f"Table {table['num']}", "clause": table.get("node"), "page": table.get("page")} if table else None,
            "viewerUrl": viewer_url(spec, table["node"], table.get("anchor")) if table else None,
            "notes": self._notes(hex_mode, "NRC 定义取自 NRC 总表的机器转换文本，可能有粘连词。"),
        }
        return _hex_all(self._with_issues(result, spec.issues_for(caption=table["id"]) if table else []), hex_mode)

    def term(self, term: str, spec_name: str | None = None) -> dict:
        q = (term or "").strip().lower()
        if len(q) < 2:
            raise KbError("bad_query", "术语至少 2 个字符")
        specs = [self.spec(spec_name)] if spec_name else [*self.specs.values()]
        exact, partial = [], []
        for s in specs:
            for t in s.terms:
                names = [t["term"].lower(), (t.get("nameZh") or "").lower(), *(a.lower() for a in t.get("alias", []))]
                row = (s, t)
                if q in names:
                    exact.append(row)
                elif any(q in n for n in names if n):
                    partial.append(row)
        rows = exact or partial[:10]
        if not rows:
            # Not in the terms/abbreviations chapters (3 and 4). Many identifiers people ask about —
            # P2Server_max, S3Server, SPRMIB — only appear in the body, so fall back to full-text search
            # and tell the caller where to read instead of failing with no lead at all.
            where = self.search(q, spec=spec_name, limit=5)
            if where["hits"] or where["jumps"]:
                return {
                    "query": term, "exact": False, "matches": [],
                    "notInTerms": True,
                    "appearsIn": [
                        {"spec": h["spec"], "clause": h["clause"], "title": h["title"],
                         "page": h["page"], "snippet": h["snippet"], "viewerUrl": h["viewerUrl"]}
                        for h in where["hits"]
                    ],
                    "jumps": where["jumps"],
                    "notes": [NOTE_AUTHORITY,
                              f"{term!r} 不是第 3/4 章的术语或缩略语，但正文中出现；appearsIn 给出所在章节，"
                              f"需要定义时用 get_clause 读该节。"],
                }
            raise KbError("not_found", f"没有术语或缩略语 {term!r}", 404)
        return {
            "query": term, "exact": bool(exact),
            "matches": [
                {"spec": s.id, "term": t["term"], "kind": t.get("kind"), "aliases": t.get("alias", []),
                 "definition": t.get("def"), "nameZh": t.get("nameZh"), "definitionZh": t.get("defZh"),
                 "clause": t.get("ref"),
                 "viewerUrl": viewer_url(s, s.nearest(t.get("ref"))) if s.nearest(t.get("ref")) else None}
                for s, t in rows
            ],
            "notes": [NOTE_AUTHORITY],
        }

    # ------------------------------------------------------------------ tables / figures / pages

    def caption(self, spec_name: str, kind: str, num: str, lang: str = "en", hex_mode: str = "0x") -> dict:
        _check(lang, ("en", "zh", "both"), "lang")
        _check(hex_mode, ("0x", "sub16"), "hex")
        spec = self.spec(spec_name)
        k = {"table": "table", "tab": "table", "t": "table", "表": "table",
             "figure": "figure", "fig": "figure", "f": "figure", "图": "figure"}.get(kind.strip().lower())
        if not k:
            raise KbError("bad_argument", "kind 取 table 或 figure")
        c = spec.captions.get(f"{k}:{num.strip().upper()}")
        if not c:
            same = [x["num"] for x in spec.captions.values() if x["kind"] == k]
            raise KbError("not_found", f"{spec.short} 没有 {k} {num!r}", 404, same[:30])
        node = spec.nodes.get(c.get("node") or "")
        blocks: list[Block] = []
        if node and c.get("inMarkdown"):
            mark = f'id="{c["anchor"]}"'
            for i, b in enumerate(node.blocks):
                if mark not in b.en:
                    continue
                if k == "figure" and "![" not in b.en:
                    # The image comes first, then the legend, then the caption.
                    for j in range(i - 1, max(-1, i - 13), -1):
                        if CAPTION_RE.search(node.blocks[j].en):
                            break
                        if "![" in node.blocks[j].en:
                            blocks.extend(node.blocks[j:i])
                            break
                blocks.append(b)
                if k == "table" and "<table" not in b.en and i + 1 < len(node.blocks) and "<table" in node.blocks[i + 1].en:
                    blocks.append(node.blocks[i + 1])
                break
        notes = self._notes(hex_mode)
        if not blocks:
            notes.insert(0, f"Markdown 中没有找到该{'表' if k == 'table' else '图'}的内容，请用 get_page_text 查看第 {c.get('page')} 页。")
        word = "Table" if k == "table" else "Figure"
        # Issues naming this table / figure, plus clause-level issues of its clause that name no table at all.
        found = spec.issues_for(caption=c["id"])
        ids = {i["id"] for i in found}
        found += [i.as_dict(spec.issue_source) for i in spec.issues_by_node.get(c.get("node") or "", [])
                  if not i.captions and i.id not in ids]
        return self._with_issues({
            **self._head(spec), "kind": k, "num": c["num"], "title": f"{word} {c['num']} — {c['title']}",
            "titleZh": c.get("titleZh"), "clause": c.get("node"), "page": c.get("page"),
            "blocks": [self._render(spec, b, lang, hex_mode) for b in blocks],
            "viewerUrl": viewer_url(spec, c["node"], c.get("anchor") if c.get("inMarkdown") else None) if c.get("node") else None,
            "notes": notes,
        }, sorted(found, key=lambda i: i["id"]))

    def page_text(self, spec_name: str, page: int) -> dict:
        spec = self.spec(spec_name)
        if not 1 <= page <= len(spec.pages):
            raise KbError("bad_argument", f"page 取 1–{len(spec.pages)}")
        return {
            **self._head(spec), "page": page, "pageCount": len(spec.pages), "text": spec.pages[page - 1],
            "pdfUrl": _url(f"{spec.pdf_path}#page={page}"),
            "notes": ["PDF 文本层原样输出（含页眉页脚、换行；下标 16 可能显示为单独的 16）。"],
        }
