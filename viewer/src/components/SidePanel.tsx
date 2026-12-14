import { useEffect, useMemo, useRef, useState } from "react";
import { useAnnotations, type Annotation } from "../annotations";
import { fmtHex, type Spec } from "../data";
import { AnnTab } from "./Annotations";
import { FoldGroup, groupBy, useFold, type ListProps, type ListView } from "./SideList";
import { summariesOf } from "./Summaries";
import type { HexMode, Lang, Nrc, SpecNode } from "../types";

type Tab = "toc" | "services" | "nrc" | "captions" | "quick" | "notes";

interface Props {
  spec: Spec;
  mode: HexMode;
  lang?: Lang;
  activeId: string | null;
  /** The 速查 page on screen, if any. */
  summary?: string;
  onOpen: (id: string, anchor?: string) => void;
  onSummary?: (id: string) => void;
  onAnnotation?: (a: Annotation) => void;
  /** Collapsed from the top bar; kept mounted so the tab and folds survive. */
  hidden?: boolean;
}

const hex = (code: string, mode: HexMode) => (mode === "0x" ? `0x${code}` : `${code}\u2081\u2086`);

const TAB_INFO: Record<Tab, { sort: string; group: string; placeholder: string }> = {
  toc: { sort: "章节顺序", group: "文档部分", placeholder: "搜索章节标题" },
  services: { sort: "服务 ID", group: "功能单元", placeholder: "搜索服务名称 / 编码" },
  nrc: { sort: "NRC 编码", group: "NRC 类别", placeholder: "搜索 NRC 名称 / 编码 / 助记符" },
  captions: { sort: "页码", group: "表 / 图", placeholder: "搜索表 / 图标题" },
  quick: { sort: "清单顺序", group: "数据类别", placeholder: "搜索速查页" },
  notes: { sort: "创建时间", group: "所在章", placeholder: "搜索批注（条目键 / 昵称 / 内容）" },
};

const VIEW_KEY = "viewer.side.view";
const DEFAULT_VIEW: ListView = { desc: false, group: false };

function useViews(): [(tab: Tab) => ListView, (tab: Tab, patch: Partial<ListView>) => void] {
  const [views, setViews] = useState<Partial<Record<Tab, ListView>>>(() => {
    try {
      return JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}") as Partial<Record<Tab, ListView>>;
    } catch {
      return {};
    }
  });
  const get = (tab: Tab) => ({ ...DEFAULT_VIEW, ...views[tab] });
  const set = (tab: Tab, patch: Partial<ListView>) =>
    setViews((prev) => {
      const next = { ...prev, [tab]: { ...DEFAULT_VIEW, ...prev[tab], ...patch } };
      localStorage.setItem(VIEW_KEY, JSON.stringify(next));
      return next;
    });
  return [get, set];
}

export function SidePanel({ spec, mode, activeId, summary, onOpen, onSummary, onAnnotation, hidden }: Props) {
  const ann = useAnnotations();
  const fold = useFold();
  const [viewOf, setView] = useViews();
  const [tab, setTab] = useState<Tab>(summary ? "quick" : "toc");
  const [filter, setFilter] = useState("");
  const tabs = useMemo(() => {
    const t: [Tab, string][] = [["toc", "目录"]];
    if (spec.data.services.length) t.push(["services", "服务"]);
    if (spec.data.nrcs.length) t.push(["nrc", "NRC"]);
    t.push(["captions", "表 / 图"]);
    if (summariesOf(spec).length) t.push(["quick", "速查"]);
    t.push(["notes", "批注"]);
    return t;
  }, [spec]);
  useEffect(() => {
    if (!tabs.some(([k]) => k === tab)) setTab("toc");
  }, [tabs, tab]);
  useEffect(() => {
    if (summary) setTab("quick");
  }, [summary]);

  const view = viewOf(tab);
  const info = TAB_INFO[tab];
  const list: ListProps = { ...view, filter, fold, foldKey: `${tab}:` };
  const tools = tab !== "notes" || (ann.conn === "ok" && !!ann.nick.trim());
  return (
    <aside className="side" hidden={hidden}>
      <nav className="tabs">
        {tabs.map(([k, label]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {label}
            {k === "notes" && ann.openCount > 0 && <span className="tab-n">{ann.openCount}</span>}
          </button>
        ))}
      </nav>
      <div className="side-tools" hidden={!tools}>
        <label className="side-search">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M10.4 10.4 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input placeholder={info.placeholder} value={filter} onChange={(e) => setFilter(e.target.value)} />
          {filter && (
            <button className="side-clear" title="清除" onClick={() => setFilter("")}>
              ×
            </button>
          )}
        </label>
        <button
          className="tool-btn"
          title={`按${info.sort}${view.desc ? "降序" : "升序"}排列，点击切换`}
          onClick={() => setView(tab, { desc: !view.desc })}
        >
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <path d={view.desc ? "M5 3v10M2 10l3 3 3-3" : "M5 13V3M2 6l3-3 3 3"} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M10 4h4M10 8h3M10 12h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          {view.desc ? "降序" : "升序"}
        </button>
        <button
          className={`tool-btn${view.group ? " on" : ""}`}
          aria-pressed={view.group}
          title={view.group ? `已按${info.group}分类，点击取消` : `按${info.group}分类`}
          onClick={() => {
            if (!view.group) fold.reset(list.foldKey);
            setView(tab, { group: !view.group });
          }}
        >
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <path d="M2 3.5h4M2 8h4M2 12.5h4M8.5 3.5H14M8.5 8H14M8.5 12.5H14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          分类
        </button>
      </div>
      <div className="side-body">
        {tab === "toc" && <Toc spec={spec} mode={mode} activeId={activeId} onOpen={onOpen} {...list} />}
        {tab === "services" && <Services spec={spec} mode={mode} activeId={activeId} onOpen={onOpen} {...list} />}
        {tab === "nrc" && <Nrcs spec={spec} mode={mode} onOpen={onOpen} {...list} />}
        {tab === "captions" && <Captions spec={spec} mode={mode} onOpen={onOpen} {...list} />}
        {tab === "quick" && <Quick spec={spec} active={summary} onSummary={(id) => onSummary?.(id)} {...list} />}
        {tab === "notes" && <AnnTab spec={spec} mode={mode} onOpen={(a) => onAnnotation?.(a)} {...list} />}
      </div>
    </aside>
  );
}

// --------------------------------------------------------------------------- 目录

const PARTS: [string, string][] = [
  ["front", "前置部分"],
  ["clause", "正文"],
  ["normative", "规范性附录"],
  ["informative", "资料性附录"],
  ["back", "参考文献"],
];

const partOf = (n: SpecNode) => (n.kind === "annex" ? (/\(normative\)/i.test(n.title) ? "normative" : "informative") : n.kind);

function Toc({ spec, mode, activeId, onOpen, filter, desc, group, fold, foldKey }: Props & ListProps) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const activeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeId) return;
    setOpen((prev) => {
      const next = new Set(prev);
      for (const a of spec.ancestors(activeId)) next.add(a.id);
      return next;
    });
  }, [activeId, spec]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeId, open]);

  const f = filter.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!f) return null;
    const keep = new Set<string>();
    for (const n of spec.data.nodes) {
      const zh = spec.zh?.titles[n.id] ?? "";
      if (spec.label(n, "iso").toLowerCase().includes(f) || spec.label(n, "0x").toLowerCase().includes(f) || n.title.toLowerCase().includes(f) || zh.includes(f)) {
        keep.add(n.id);
        for (const a of spec.ancestors(n.id)) keep.add(a.id);
      }
    }
    return keep;
  }, [f, spec]);

  const ordered = (ids: string[]) => (desc ? [...ids].reverse() : ids);

  const render = (id: string) => {
    if (matches && !matches.has(id)) return null;
    const n = spec.node(id)!;
    const expanded = matches ? true : open.has(id);
    const svc = spec.serviceByNode.get(id);
    return (
      <div key={id}>
        <div
          ref={id === activeId ? activeRef : undefined}
          className={`toc-row${id === activeId ? " active" : ""}`}
          style={{ paddingLeft: 6 + n.level * 14 }}
          onClick={() => onOpen(id)}
          title={`${spec.translated ? fmtHex(n.title, mode) + " · " : ""}p.${n.page}`}
        >
          <span
            className={`caret${n.children.length ? "" : " leaf"}`}
            onClick={(e) => {
              e.stopPropagation();
              setOpen((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              });
            }}
          >
            {n.children.length ? (expanded ? "▾" : "▸") : ""}
          </span>
          {svc && <span className="sid">{hex(svc.sid, mode)}</span>}
          <span className="toc-num">{n.num}</span>
          <span className="toc-title">{svc ? svc.name : fmtHex(spec.title(n), mode)}</span>
          {spec.translated && spec.hasZh(id) && <span className="zh-dot" title="本节有中文译文" />}
          <span className="toc-page">{n.page}</span>
        </div>
        {expanded && ordered(n.children).map(render)}
      </div>
    );
  };

  const roots = spec.roots.filter((id) => !matches || matches.has(id));
  if (!group) return <div className="toc">{ordered(roots).map(render)}</div>;
  const parts = ordered(PARTS.map(([k]) => k));
  return (
    <div className="toc">
      {parts.map((k) => {
        const items = roots.filter((id) => partOf(spec.node(id)!) === k);
        if (!items.length) return null;
        return (
          <FoldGroup key={k} id={`${foldKey}${k}`} title={PARTS.find(([p]) => p === k)![1]} count={items.length} fold={fold} force={!!f}>
            {ordered(items).map(render)}
          </FoldGroup>
        );
      })}
    </div>
  );
}

// --------------------------------------------------------------------------- 服务

function Services({ spec, mode, activeId, onOpen, filter, desc, group, fold, foldKey }: Props & ListProps) {
  const f = filter.trim().toLowerCase().replace(/^0x/, "");
  const dir = desc ? -1 : 1;
  const unitOfActive = activeId ? spec.unitOf(activeId)?.id : null;
  const unitName = (s: (typeof spec.data.services)[number]) => `${s.unit} ${s.unitTitle ?? ""}`.replace(/ functional unit$/, "").trim();
  const list = spec.data.services
    .filter((s) => !f || s.name.toLowerCase().includes(f) || s.sid.toLowerCase().startsWith(f))
    .sort((a, b) => dir * (parseInt(a.sid, 16) - parseInt(b.sid, 16)));
  const row = (s: (typeof list)[number], hint?: string) => (
    <div key={s.sid} className={`svc-row${unitOfActive === s.node ? " active" : ""}`} onClick={() => onOpen(s.node)} title={hint}>
      <span className="sid">{hex(s.sid, mode)}</span>
      <span className="svc-name">{s.name}</span>
      <span className="toc-page">{s.page}</span>
    </div>
  );
  if (!group) return <div className="side-flat">{list.map((s) => row(s, unitName(s)))}</div>;
  const groups = groupBy(list, unitName).sort((a, b) => dir * (parseFloat(a[1][0].unit ?? "0") - parseFloat(b[1][0].unit ?? "0")));
  return (
    <div>
      {groups.map(([unit, items]) => (
        <FoldGroup key={unit} id={`${foldKey}${unit}`} title={unit} count={items.length} fold={fold} force={!!f}>
          {items.map((s) => row(s))}
        </FoldGroup>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------- NRC

/** ISO 14229-1 Annex A: general NRCs, conditionsNotCorrect sub-codes (0x81–0x94), manufacturer range, reserved values. */
const NRC_CLASSES: [string, string][] = [
  ["general", "通用 NRC"],
  ["cond", "条件不满足类"],
  ["oem", "厂商自定义"],
  ["reserved", "保留"],
];

function nrcClass(n: Nrc): string {
  if (/reserved/i.test(n.name)) return "reserved";
  if (/manufacturer/i.test(n.name)) return "oem";
  const c = parseInt(n.code, 16);
  return c >= 0x81 && c <= 0x94 ? "cond" : "general";
}

function Nrcs({ spec, mode, onOpen, filter, desc, group, fold, foldKey }: Omit<Props, "activeId"> & ListProps) {
  const [sel, setSel] = useState<string | null>(null);
  const f = filter.trim().toLowerCase().replace(/^0x/, "");
  const dir = desc ? -1 : 1;
  const list = spec.data.nrcs
    .filter((n) => !f || n.code.toLowerCase().startsWith(f) || n.name.toLowerCase().includes(f) || n.mnemonic.toLowerCase().includes(f))
    .sort((a, b) => dir * (parseInt(a.code, 16) - parseInt(b.code, 16)));
  const row = (n: Nrc) => {
    const reserved = !!n.end || /reserved/i.test(n.name);
    const key = n.code + (n.end ?? "");
    return (
      <div key={key} className={`nrc${reserved ? " reserved" : ""}`}>
        <div className="nrc-row" onClick={() => setSel(sel === key ? null : key)}>
          <span className="sid nrc-code">
            {hex(n.code, mode)}
            {n.end ? `–${hex(n.end, mode)}` : ""}
          </span>
          <span className="svc-name" title={spec.nrcZh(n.code)}>
            {n.name}
            {spec.translated && spec.nrcZh(n.code) && <span className="zh-gloss">{spec.nrcZh(n.code)}</span>}
          </span>
          <span className="mnemonic">{n.mnemonic}</span>
        </div>
        {sel === key && (
          <div className="nrc-detail">
            <p>{fmtHex(n.desc, mode).slice(0, 600) || "—"}</p>
            {n.services.length > 0 && (
              <div className="chips">
                <span className="muted">出现在服务的 NRC 表：</span>
                {n.services.map((sid) => {
                  const s = spec.serviceBySid.get(sid)!;
                  const nrcNode = spec.descendants(s.node).find((d) => /negative response codes/i.test(d.title));
                  return (
                    <button key={sid} className="chip" onClick={() => onOpen(nrcNode?.id ?? s.node)} title={s.name}>
                      {hex(sid, mode)} {s.name}
                    </button>
                  );
                })}
              </div>
            )}
            <button className="link" onClick={() => onOpen("A.1", "tbl-A-1")}>
              在 Table A.1 中查看 →
            </button>
          </div>
        )}
      </div>
    );
  };
  if (!group) return <div className="side-flat">{list.map(row)}</div>;
  return (
    <div>
      {NRC_CLASSES.map(([k, label]) => {
        const items = list.filter((n) => nrcClass(n) === k);
        if (!items.length) return null;
        return (
          <FoldGroup key={k} id={`${foldKey}${k}`} title={label} count={items.length} fold={fold} force={!!f}>
            {items.map(row)}
          </FoldGroup>
        );
      })}
    </div>
  );
}

// --------------------------------------------------------------------------- 速查

function Quick({ spec, active, onSummary, filter, desc, group, fold, foldKey }: { spec: Spec; active?: string; onSummary: (id: string) => void } & ListProps) {
  const f = filter.trim().toLowerCase();
  const all = summariesOf(spec);
  const list = (desc ? [...all].reverse() : all).filter((s) => !f || `${s.title} ${s.category}`.toLowerCase().includes(f));
  const row = (s: (typeof list)[number]) => (
    <div key={s.id} className={`quick-row${active === s.id ? " active" : ""}`} onClick={() => onSummary(s.id)}>
      <span className="quick-title">{s.title}</span>
      <span className="quick-detail">{s.detail(spec)}</span>
    </div>
  );
  if (!list.length) return <p className="muted pad">没有匹配的速查页</p>;
  if (!group) return <div className="side-flat">{list.map(row)}</div>;
  return (
    <div>
      {groupBy(list, (s) => s.category).map(([cat, items]) => (
        <FoldGroup key={cat} id={`${foldKey}${cat}`} title={cat} count={items.length} fold={fold} force={!!f}>
          {items.map(row)}
        </FoldGroup>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------- 表 / 图

function Captions({ spec, mode, onOpen, filter, desc, group, fold, foldKey }: Omit<Props, "activeId"> & ListProps) {
  const f = filter.trim().toLowerCase();
  const dir = desc ? -1 : 1;
  const zhOf = (anchor: string) => spec.zh?.captions[anchor] ?? "";
  const list = spec.data.captions
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => !f || `${c.kind} ${c.num} ${c.title}`.toLowerCase().includes(f) || zhOf(c.anchor).includes(f))
    .sort((a, b) => dir * (a.c.page - b.c.page || a.i - b.i))
    .map(({ c }) => c);
  const row = (c: (typeof list)[number]) => (
    <div key={c.id} className="cap-row" onClick={() => c.node && onOpen(c.node, c.anchor)} title={`${spec.translated ? c.title + " · " : ""}p.${c.page}`}>
      <span className={`cap-kind ${c.kind}`}>{c.kind === "table" ? "表" : "图"}</span>
      <span className="toc-num">{c.num}</span>
      <span className="toc-title">{fmtHex((spec.translated && zhOf(c.anchor)) || c.title, mode)}</span>
      <span className="toc-page">{c.page}</span>
    </div>
  );
  if (!group) return <div className="side-flat">{list.map(row)}</div>;
  return (
    <div>
      {(["table", "figure"] as const).map((kind) => {
        const items = list.filter((c) => c.kind === kind);
        if (!items.length) return null;
        return (
          <FoldGroup key={kind} id={`${foldKey}${kind}`} title={kind === "table" ? "表" : "图"} count={items.length} fold={fold} force={!!f}>
            {items.map(row)}
          </FoldGroup>
        );
      })}
    </div>
  );
}
