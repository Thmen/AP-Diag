import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Markdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import { useAnnotations } from "../annotations";
import { fmtHex, plainText, textKey, type Spec } from "../data";
import { rehypeFigurePdf, rehypeHex, rehypeLongCells, rehypeTables, rehypeHighlight, rehypeTerms } from "../hast";
import type { BlockMeta, HexMode, Lang, SpecNode, TextAnchor } from "../types";
import { AnnPanel, type NoteTarget } from "./Annotations";
import { captionOf, Lightbox, type LightboxImage } from "./Lightbox";
import { ServiceCard } from "./ServiceCard";

interface Props {
  spec: Spec;
  targetId: string;
  /** Changes on every navigation, including a repeated click on the current link, so the target is scrolled to again. */
  nav: object;
  anchor?: string;
  terms: string[];
  mode: HexMode;
  lang: Lang;
  seek: TextAnchor | null;
  onActive: (id: string) => void;
  onReadPage: (page: number) => void;
  onOpen: (id: string, anchor?: string) => void;
  onPdfPage: (page: number) => void;
  onLocate: (a: TextAnchor) => void;
  onSeekResult: (found: boolean) => void;
  /** Jump to the block of a note (from the side panel); cleared through onAnnFocused once handled. */
  annFocus: { key: string; seq: number } | null;
  onAnnFocused: () => void;
}

interface Pop {
  x: number;
  y: number;
  kind: string;
  title: string;
  body: string;
  foot: string;
}

const BLOCK_SEL = ".md-body > *:not(.pg):not(.bk)";
const PG_MARK = /^<div class="pg" data-page="(\d+)"/;

/** Index of the English source block a rendered element belongs to (nearest preceding .bk marker). */
function sourceOf(el: Element): { node: string; k: number } | null {
  for (let s = el.previousElementSibling; s; s = s.previousElementSibling)
    if (s.classList.contains("bk")) {
      const node = el.closest<HTMLElement>("section")?.dataset.node;
      return node ? { node, k: Number((s as HTMLElement).dataset.k) } : null;
    }
  return null;
}

/** PDF page of a rendered block: nearest preceding page marker, else the section start page. */
function pageOf(el: Element): number {
  for (let s = el.previousElementSibling; s; s = s.previousElementSibling)
    if (s.classList.contains("pg")) return Number((s as HTMLElement).dataset.page);
  return Number(el.closest<HTMLElement>("section")?.dataset.page ?? 0);
}

/**
 * PDF page of a block that may be one table spanning several pages.
 *
 * A `data-page` attribute on a row (written by `Body` from the build-time row→page runs) wins, so a
 * long table reports the page its visible row is on instead of the block's first page.
 */
function pageOfDeep(el: Element): number {
  const row = el.closest<HTMLElement>("[data-page]");
  if (row?.dataset.page) return Number(row.dataset.page);
  const cell = el.closest<HTMLElement>("td,th");
  const host = cell?.closest<HTMLElement>("[data-page]");
  if (host?.dataset.page) return Number(host.dataset.page);
  return pageOf(el);
}

export function Reader(props: Props) {
  const { spec, targetId, nav, anchor, terms, mode, lang, seek, onActive, onReadPage, onOpen, onPdfPage, onLocate, onSeekResult, annFocus, onAnnFocused } = props;
  const ann = useAnnotations();
  const unit = spec.unitOf(targetId)!;
  const scroller = useRef<HTMLDivElement>(null);
  const [pop, setPop] = useState<Pop | null>(null);
  const [gutter, setGutter] = useState<{ top: number; el: HTMLElement } | null>(null);
  const [keyInfo, setKeyInfo] = useState<{ top: number; meta: BlockMeta } | null>(null);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [note, setNote] = useState<{ top: number; target: NoteTarget } | null>(null);
  const suppressSpy = useRef(false);

  const sections = useMemo(() => {
    if (unit.level === 0 && unit.children.length && unit.kind !== "annex") return [unit];
    return [unit, ...spec.descendants(unit.id)];
  }, [unit, spec]);
  const showChildCards = sections.length === 1 && unit.children.length > 0;
  const svc = spec.serviceByNode.get(unit.id);

  /** English source blocks of the unit with their PDF page, for PDF → text lookups in any language. */
  const sourceBlocks = useMemo(() => {
    const out: { node: string; k: number; page: number; key: string }[] = [];
    for (const n of sections) {
      let page = n.page;
      spec.blocks(n.id).forEach((b, k) => {
        const m = PG_MARK.exec(b);
        if (m) page = Number(m[1]);
        else if (b.trim()) out.push({ node: n.id, k, page, key: textKey(plainText(b)) });
      });
    }
    return out;
  }, [sections, spec]);

  useLayoutEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const sec = root.querySelector<HTMLElement>(`[data-node="${CSS.escape(targetId)}"]`);
    // `blk-<k>`: a body block of the target section (links from the query service, keyed like `10.4.1#3`).
    const blk = anchor ? /^blk-(\d+)$/.exec(anchor) : null;
    let el: HTMLElement | null = blk
      ? ((sec?.querySelector(`.bk[data-k="${blk[1]}"]`)?.nextElementSibling as HTMLElement | null) ?? null)
      : anchor
        ? root.querySelector(`#${CSS.escape(anchor)}`)
        : null;
    if (!el && terms.length && sec) el = sec.querySelector("mark");
    if (!el) el = sec;
    suppressSpy.current = true;
    if (el && blk && el !== sec) el.scrollIntoView({ block: "center" });
    else if (el && targetId !== unit.id) el.scrollIntoView({ block: "start" });
    else if (el && anchor) el.scrollIntoView({ block: "center" });
    else root.scrollTop = 0;
    if (el && el !== sec) flash(el);
    onActive(targetId);
    const t = setTimeout(() => (suppressSpy.current = false), 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav, unit.id, targetId, anchor, terms.join("|")]);

  useLayoutEffect(() => {
    const root = scroller.current;
    if (!seek || !root) return;
    const key = textKey(seek.text);
    const sigs = [key.slice(0, 28), key.slice(8, 36), key.slice(0, 16)].filter((s) => s.length >= 10);
    const near = sourceBlocks.filter((b) => Math.abs(b.page - seek.page) <= 1);
    const src = [near, sourceBlocks].flatMap((list) => sigs.map((sig) => list.find((b) => b.key.includes(sig)))).find(Boolean);
    const hit = src
      ? root.querySelector<HTMLElement>(`section[data-node="${CSS.escape(src.node)}"] .bk[data-k="${src.k}"]`)?.nextElementSibling as HTMLElement | null
      : null;
    if (hit) {
      suppressSpy.current = true;
      hit.scrollIntoView({ block: "center" });
      flash(hit);
      setTimeout(() => (suppressSpy.current = false), 150);
    }
    onSeekResult(!!hit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek?.seq, unit.id]);

  /** Highlight rendered blocks that carry notes. The marks live on the DOM, so redo them after any re-render. */
  useLayoutEffect(() => {
    const root = scroller.current;
    if (!root) return;
    for (const e of root.querySelectorAll<HTMLElement>(".has-ann")) {
      e.classList.remove("has-ann");
      delete e.dataset.ann;
    }
    if (!ann.byKey.size) return;
    for (const sec of root.querySelectorAll<HTMLElement>("section[data-node]"))
      for (const bk of sec.querySelectorAll<HTMLElement>(".bk[data-k]")) {
        const list = ann.byKey.get(`${sec.dataset.node}#${bk.dataset.k}`);
        const el = bk.nextElementSibling as HTMLElement | null;
        if (!list?.length || !el) continue;
        el.classList.add("has-ann");
        el.dataset.ann = String(list.length);
        el.classList.toggle("ann-open", list.some((a) => a.status === "open"));
      }
  }, [ann.byKey, lang, sections, spec]);

  const noteCount = (el: HTMLElement) => {
    const src = sourceOf(el);
    return src ? ann.byKey.get(`${src.node}#${src.k}`)?.length ?? 0 : 0;
  };

  /** Open the note panel on a rendered block. */
  const openNote = (el: HTMLElement) => {
    const src = sourceOf(el);
    const host = scroller.current;
    if (!src || !host) return;
    const meta = spec.blockMeta(src.node, src.k);
    setNote({
      top: el.getBoundingClientRect().bottom - host.getBoundingClientRect().top + host.scrollTop + 6,
      target: { key: meta.key, hash: meta.hash, page: pageOfDeep(el), lang },
    });
  };

  // A note was picked in the side panel: scroll to its block once that block is rendered (the route may still be changing).
  useLayoutEffect(() => {
    const root = scroller.current;
    if (!annFocus || !root) return;
    const at = annFocus.key.lastIndexOf("#");
    const node = annFocus.key.slice(0, at);
    const k = annFocus.key.slice(at + 1);
    // Wait until the route has actually moved to the note's section, or the section-start scroll above would win.
    if (node !== targetId) return;
    const el = root.querySelector<HTMLElement>(`section[data-node="${CSS.escape(node)}"] .bk[data-k="${CSS.escape(k)}"]`)?.nextElementSibling as HTMLElement | null;
    if (!el) return;
    suppressSpy.current = true;
    el.scrollIntoView({ block: "center" });
    flash(el);
    openNote(el);
    onAnnFocused();
    const t = setTimeout(() => (suppressSpy.current = false), 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annFocus?.seq, unit.id, targetId]);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    let raf = 0;
    const onScroll = () => {
      setPop(null);
      setGutter(null);
      setKeyInfo(null);
      if (suppressSpy.current) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const box = root.getBoundingClientRect();
        const top = box.top + 90;
        const readingLine = box.top + box.height * 0.3;
        let cur: string | null = null;
        let page = 0;
        for (const s of root.querySelectorAll<HTMLElement>("[data-node], .pg")) {
          const y = s.getBoundingClientRect().top;
          if (y > readingLine) break;
          if (s.dataset.node && y <= top) cur = s.dataset.node;
          page = Number(s.dataset.page) || page;
        }
        // Inside a table that spans several PDF pages the block's own marker is stale: use the row.
        for (const r of root.querySelectorAll<HTMLElement>("tr[data-page]")) {
          const y = r.getBoundingClientRect().top;
          if (y > readingLine) break;
          page = Number(r.dataset.page) || page;
        }
        if (cur) onActive(cur);
        if (page) onReadPage(page);
      });
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => root.removeEventListener("scroll", onScroll);
  }, [onActive, onReadPage]);

  const resolveXref = (ref: string): (Pop & { id: string; anchor?: string; page: number }) | null => {
    const [kind, key] = ref.split(/:(.*)/s);
    if (kind === "node") {
      const n = spec.node(key);
      if (!n) return null;
      const body = spec.text(n.id) || spec.descendants(n.id).map((d) => spec.label(d, mode)).slice(0, 6).join(" · ");
      return { x: 0, y: 0, kind: "章节", id: n.id, title: spec.label(n, mode), body: fmtHex(body.slice(0, 280), mode), foot: `p.${n.page} · 点击跳转`, page: n.page };
    }
    const c = spec.captionById.get(ref);
    if (!c?.node) return null;
    const owner = spec.node(c.node)!;
    return {
      x: 0,
      y: 0,
      kind: c.kind === "table" ? "表" : "图",
      id: c.node,
      anchor: c.inMarkdown ? c.anchor : undefined,
      title:
        spec.translated && spec.zh!.captions[c.anchor]
          ? `${c.kind === "table" ? "表" : "图"} ${c.num} — ${fmtHex(spec.zh!.captions[c.anchor], mode)}`
          : `${c.kind === "table" ? "Table" : "Figure"} ${c.num} — ${fmtHex(c.title, mode)}`,
      body: `位于 ${spec.label(owner, mode)}`,
      foot: `p.${c.page} · 点击跳转`,
      page: c.page,
    };
  };

  const onClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    const a = t.closest<HTMLElement>("a.xref");
    if (a) {
      e.preventDefault();
      const r = resolveXref(a.dataset.ref ?? "");
      if (r) onOpen(r.id, r.anchor);
      setPop(null);
      return;
    }
    const term = t.closest<HTMLElement>(".term");
    if (term && (e.ctrlKey || e.metaKey)) {
      const g = spec.glossary.get(term.dataset.term ?? "");
      if (g) onOpen(g.target.id, g.target.anchor);
      return;
    }
    const img = t.closest("img");
    if (img) setLightbox({ src: img.getAttribute("src") ?? "", caption: captionOf(img) });
  };

  const placePop = (el: HTMLElement, p: Omit<Pop, "x" | "y">) => {
    const box = el.getBoundingClientRect();
    const host = scroller.current!.getBoundingClientRect();
    setPop({ x: box.left - host.left, y: box.bottom - host.top + scroller.current!.scrollTop + 6, ...p });
  };

  const onOver = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    const a = t.closest<HTMLElement>("a.xref");
    if (a) {
      const r = resolveXref(a.dataset.ref ?? "");
      if (r) placePop(a, r);
      return;
    }
    const term = t.closest<HTMLElement>(".term");
    if (term) {
      const g = spec.glossary.get(term.dataset.term ?? "");
      const KIND = { term: `术语 ${spec.data.terms.find((x) => x.term === term.dataset.term || x.alias.includes(term.dataset.term ?? ""))?.ref ?? ""}`, abbr: "缩略语", nrc: "NRC", service: "服务" };
      const zh = spec.translated && g?.titleZh;
      if (g)
        placePop(term, {
          kind: KIND[g.kind],
          title: fmtHex(zh ? g.titleZh! : g.title, mode),
          body: fmtHex(zh && g.bodyZh !== undefined ? g.bodyZh : g.body, mode),
          foot: "Ctrl+点击 跳到定义",
        });
    }
  };

  const onMove = (e: MouseEvent) => {
    const block = (e.target as HTMLElement).closest<HTMLElement>(BLOCK_SEL);
    if (!block || block === gutter?.el) return;
    const host = scroller.current!.getBoundingClientRect();
    setGutter({ top: block.getBoundingClientRect().top - host.top + scroller.current!.scrollTop, el: block });
  };

  const crumbs = spec.ancestors(unit.id);

  return (
    <div className="reader" ref={scroller} onClick={onClick} onMouseOver={onOver} onMouseMove={onMove} onMouseLeave={() => setPop(null)}>
      <div className="crumbs">
        {crumbs.map((c) => (
          <span key={c.id}>
            <a onClick={() => onOpen(c.id)}>{spec.label(c, mode)}</a> ›{" "}
          </span>
        ))}
        <span>{spec.label(unit, mode)}</span>
        <span className="muted"> · p.{unit.page}–{spec.endPage(unit.id)}</span>
      </div>
      {sections.map((n, i) => (
        <div key={n.id}>
          <Section node={n} spec={spec} mode={mode} lang={lang} terms={terms} root={unit} onPdfPage={onPdfPage} />
          {i === 0 && svc && <ServiceCard key={svc.sid} spec={spec} svc={svc} mode={mode} onOpen={onOpen} />}
        </div>
      ))}
      {showChildCards && (
        <div className="cards">
          {unit.children.map((cid) => {
            const c = spec.node(cid)!;
            const s = spec.serviceByNode.get(cid);
            return (
              <div key={cid} className="card" onClick={() => onOpen(cid)}>
                <div className="card-title">
                  {s && <span className="sid">{mode === "0x" ? `0x${s.sid}` : `${s.sid}\u2081\u2086`}</span>}
                  {spec.label(c, mode)}
                </div>
                <div className="muted">
                  p.{c.page} · {spec.descendants(cid).length} 个子节
                </div>
              </div>
            );
          })}
        </div>
      )}
      {gutter && (
        <>
          <button
            className="gutter"
            style={{ top: gutter.top }}
            title="在 PDF 中定位这一段"
            onClick={(e) => {
              e.stopPropagation();
              const src = sourceOf(gutter.el);
              const text = src ? spec.enBlockText(src.node, src.k) : gutter.el.textContent ?? "";
              onLocate({ page: pageOfDeep(gutter.el), text: text.slice(0, 600), seq: Date.now() });
            }}
          >
            ⇥
          </button>
          <button
            className="gutter gutter-key"
            style={{ top: gutter.top + 24 }}
            title="条目键、译文文件与审阅状态（校对用）"
            onClick={(e) => {
              e.stopPropagation();
              const src = sourceOf(gutter.el);
              if (src) setKeyInfo({ top: gutter.top, meta: spec.blockMeta(src.node, src.k) });
            }}
          >
            #
          </button>
          <button
            className="gutter gutter-ann"
            style={{ top: gutter.top + 48 }}
            title="给这一段添加批注 / 查看批注"
            onClick={(e) => {
              e.stopPropagation();
              openNote(gutter.el);
            }}
          >
            ✎
            {noteCount(gutter.el) > 0 && <span className="ann-n">{noteCount(gutter.el)}</span>}
          </button>
        </>
      )}
      {note && <AnnPanel key={note.target.key} top={note.top} target={note.target} onClose={() => setNote(null)} />}
      {keyInfo && (
        <KeyPanel top={keyInfo.top} meta={keyInfo.meta} memory={spec.memory} onClose={() => setKeyInfo(null)} />
      )}
      {pop && (
        <div className="pop" style={{ left: Math.max(8, pop.x), top: pop.y }} onMouseLeave={() => setPop(null)}>
          <div className="pop-kind">{pop.kind}</div>
          <div className="pop-title">{pop.title}</div>
          {pop.body && <div className="pop-body">{pop.body}</div>}
          <div className="muted">{pop.foot}</div>
        </div>
      )}
      {lightbox && <Lightbox image={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}

const STATE_LABEL: Record<BlockMeta["state"], string> = {
  t: "已译",
  s: "沿用原文",
  u: "未译",
  x: "原文已变更，译文过期",
  "?": "无译文数据",
};

function KeyPanel({ top, meta, memory, onClose }: { top: number; meta: BlockMeta; memory: string; onClose: () => void }) {
  const [copied, setCopied] = useState("");
  const header = `@@ ${meta.key}${meta.hash ? ` ${meta.hash}` : ""}`;
  const locate = `rg -n "^@@ ${meta.key} " ${memory}/blocks`;
  const copy = (label: string, text: string) => {
    // navigator.clipboard only exists on HTTPS or localhost; the LAN reader is plain http://<ip>.
    if (!navigator.clipboard) {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.append(area);
      area.select();
      setCopied(document.execCommand("copy") ? label : "复制失败");
      area.remove();
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => setCopied(label),
      () => setCopied("复制失败"),
    );
  };
  return (
    <div className="key-panel" style={{ top }} onClick={(e) => e.stopPropagation()}>
      <div className="key-row">
        <b>{meta.key}</b>
        {meta.hash && <code>{meta.hash}</code>}
        <button className="link key-close" onClick={onClose}>
          ×
        </button>
      </div>
      <div>
        状态：<span className={`key-state s-${meta.state}`}>{STATE_LABEL[meta.state]}</span>
        {" · "}
        {meta.reviewed ? <span className="key-reviewed">已审（{meta.reviewed}）</span> : <span className="muted">未审</span>}
      </div>
      <div className="key-file">{meta.file ?? "尚无译文条目：新译时写入对应章节的 blocks 文件"}</div>
      <div className="key-actions">
        <button onClick={() => copy("已复制条目头", header)}>复制条目头</button>
        <button onClick={() => copy("已复制定位命令", locate)}>复制定位命令</button>
        {copied && <span className="muted">{copied}</span>}
      </div>
    </div>
  );
}

function flash(el: HTMLElement) {
  el.classList.remove("flash");
  void el.offsetWidth;
  el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1600);
}

const Section = memo(function Section({
  node,
  spec,
  mode,
  lang,
  terms,
  root,
  onPdfPage,
}: {
  node: SpecNode;
  spec: Spec;
  mode: HexMode;
  lang: Lang;
  terms: string[];
  root: SpecNode;
  onPdfPage: (p: number) => void;
}) {
  const depth = Math.min(6, 1 + node.level - root.level);
  const H = `h${depth}` as "h1";
  const svc = spec.serviceByNode.get(node.id);
  const md = useMemo(() => (node.md ? spec.nodeMd(node.id, lang) : ""), [node, spec, lang]);
  const zhTitle = spec.zh?.titles[node.id];
  const title = lang !== "en" && zhTitle ? zhTitle : node.title;
  return (
    <section data-node={node.id} data-page={node.page} id={`sec-${node.id}`}>
      <H className="sec-title">
        {svc && <span className="sid big">{mode === "0x" ? `0x${svc.sid}` : `${svc.sid}\u2081\u2086`}</span>}
        <span>
          {fmtHex(node.num ? `${node.num} ${title}` : title, mode)}
          {lang === "bi" && zhTitle && zhTitle !== node.title && <span className="en-sub">{fmtHex(node.title, mode)}</span>}
        </span>
        {lang === "zh" && node.md && spec.pendingZh(node.id) && <span className="untr-badge">本节未译</span>}
        <button className="page-badge" title="在右侧 PDF 中打开该页" onClick={() => onPdfPage(node.page)}>
          p.{node.page}
        </button>
      </H>
      {md && (
        <Body
          md={md}
          mode={mode}
          terms={terms}
          mdBase={spec.mdBase}
          glossaryRe={spec.glossaryRe}
          page={node.page}
          onPdfPage={onPdfPage}
          tablePages={(k, rows) => spec.tableRowPages(node.id, k, rows)}
          contNote={(k, p) => spec.contNote(node.id, k, p, lang)}
        />
      )}
    </section>
  );
});

const Body = memo(function Body({
  md,
  mode,
  terms,
  mdBase,
  glossaryRe,
  page,
  onPdfPage,
  tablePages,
  contNote,
}: {
  md: string;
  mode: HexMode;
  terms: string[];
  mdBase: string;
  glossaryRe: RegExp | null;
  page: number;
  onPdfPage: (page: number) => void;
  /** Row→page of block `k` for its rendered row texts; null when the table does not span a break. */
  tablePages: (k: number, rows: string[]) => number[] | null;
  /** The PDF's `Table N (continued)` label for block `k` on `page`, in the reading language. */
  contNote: (k: number, page: number) => string | null;
}) {
  return (
    <div
      className="md-body"
      onClick={(e) => {
        const btn = (e.target as HTMLElement).closest<HTMLElement>(".fig-pdf");
        if (!btn) return;
        e.stopPropagation();
        onPdfPage(Number(btn.dataset.page));
      }}
    >
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[
          rehypeRaw,
          [rehypeFigurePdf, { page }],
          [rehypeTables, { pages: tablePages, note: contNote }],
          rehypeLongCells,
          [rehypeHighlight, { terms }],
          [rehypeTerms, { re: glossaryRe }],
          [rehypeHex, { mode }],
        ]}
        components={{
          img: ({ src, alt }) => (
            <img src={typeof src === "string" ? src.replace(/^\.?\/?images\//, mdBase + "images/") : undefined} alt={alt ?? ""} loading="lazy" />
          ),
          table: ({ node: _node, ...props }) => (
            <div className="table-wrap">
              <table {...props} />
            </div>
          ),
        }}
      >
        {md}
      </Markdown>
    </div>
  );
}, (a, b) =>
  a.md === b.md && a.mode === b.mode && a.terms === b.terms && a.mdBase === b.mdBase && a.glossaryRe === b.glossaryRe && a.page === b.page,
);
