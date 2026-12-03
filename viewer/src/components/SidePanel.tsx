import { useEffect, useMemo, useRef, useState } from "react";
import { useAnnotations, type Annotation } from "../annotations";
import { fmtHex, type Spec } from "../data";
import { AnnTab } from "./Annotations";
import type { HexMode, Lang } from "../types";

type Tab = "toc" | "services" | "nrc" | "captions" | "notes";

interface Props {
  spec: Spec;
  mode: HexMode;
  lang?: Lang;
  activeId: string | null;
  onOpen: (id: string, anchor?: string) => void;
  onAnnotation?: (a: Annotation) => void;
}

const hex = (code: string, mode: HexMode) => (mode === "0x" ? `0x${code}` : `${code}\u2081\u2086`);

export function SidePanel({ spec, mode, activeId, onOpen, onAnnotation }: Props) {
  const ann = useAnnotations();
  const [tab, setTab] = useState<Tab>("toc");
  const [filter, setFilter] = useState("");
  const tabs = useMemo(() => {
    const t: [Tab, string][] = [["toc", "目录"]];
    if (spec.data.services.length) t.push(["services", "服务"]);
    if (spec.data.nrcs.length) t.push(["nrc", "NRC"]);
    t.push(["captions", "表 / 图"], ["notes", "批注"]);
    return t;
  }, [spec]);
  useEffect(() => {
    if (!tabs.some(([k]) => k === tab)) setTab("toc");
  }, [tabs, tab]);
  return (
    <aside className="side">
      <nav className="tabs">
        {tabs.map(([k, label]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {label}
            {k === "notes" && ann.openCount > 0 && <span className="tab-n">{ann.openCount}</span>}
          </button>
        ))}
      </nav>
      <input
        className="side-filter"
        placeholder={tab === "toc" ? "过滤章节标题…" : tab === "captions" ? "过滤表/图标题…" : tab === "notes" ? "过滤批注（条目键 / 昵称 / 内容）…" : "过滤名称 / 编码…"}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <div className="side-body">
        {tab === "toc" && <Toc spec={spec} mode={mode} activeId={activeId} filter={filter} onOpen={onOpen} />}
        {tab === "services" && <Services spec={spec} mode={mode} activeId={activeId} filter={filter} onOpen={onOpen} />}
        {tab === "nrc" && <Nrcs spec={spec} mode={mode} filter={filter} onOpen={onOpen} />}
        {tab === "captions" && <Captions spec={spec} mode={mode} filter={filter} onOpen={onOpen} />}
        {tab === "notes" && <AnnTab spec={spec} mode={mode} filter={filter} onOpen={(a) => onAnnotation?.(a)} />}
      </div>
    </aside>
  );
}

function Toc({ spec, mode, activeId, filter, onOpen }: Props & { filter: string }) {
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
        {expanded && n.children.map(render)}
      </div>
    );
  };
  return <div className="toc">{spec.roots.map(render)}</div>;
}

function Services({ spec, mode, activeId, filter, onOpen }: Props & { filter: string }) {
  const f = filter.trim().toLowerCase().replace(/^0x/, "");
  const unitOfActive = activeId ? spec.unitOf(activeId)?.id : null;
  const groups = new Map<string, typeof spec.data.services>();
  for (const s of spec.data.services) {
    if (f && !s.name.toLowerCase().includes(f) && !s.sid.toLowerCase().startsWith(f)) continue;
    const k = `${s.unit} ${s.unitTitle ?? ""}`;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  return (
    <div>
      {[...groups].map(([unit, list]) => (
        <section key={unit} className="group">
          <h4>{unit.replace(/ functional unit$/, "")}</h4>
          {list.map((s) => (
            <div key={s.sid} className={`svc-row${unitOfActive === s.node ? " active" : ""}`} onClick={() => onOpen(s.node)}>
              <span className="sid">{hex(s.sid, mode)}</span>
              <span className="svc-name">{s.name}</span>
              <span className="toc-page">{s.page}</span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function Nrcs({ spec, mode, filter, onOpen }: Omit<Props, "activeId"> & { filter: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const f = filter.trim().toLowerCase().replace(/^0x/, "");
  const list = spec.data.nrcs.filter(
    (n) => !f || n.code.toLowerCase().startsWith(f) || n.name.toLowerCase().includes(f) || n.mnemonic.toLowerCase().includes(f),
  );
  return (
    <div>
      {list.map((n) => {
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
      })}
    </div>
  );
}

function Captions({ spec, mode, filter, onOpen }: Omit<Props, "activeId"> & { filter: string }) {
  const f = filter.trim().toLowerCase();
  const zhOf = (anchor: string) => spec.zh?.captions[anchor] ?? "";
  const list = spec.data.captions.filter((c) => !f || `${c.kind} ${c.num} ${c.title}`.toLowerCase().includes(f) || zhOf(c.anchor).includes(f));
  return (
    <div>
      {list.map((c) => (
        <div key={c.id} className="cap-row" onClick={() => c.node && onOpen(c.node, c.anchor)} title={`${spec.translated ? c.title + " · " : ""}p.${c.page}`}>
          <span className={`cap-kind ${c.kind}`}>{c.kind === "table" ? "表" : "图"}</span>
          <span className="toc-num">{c.num}</span>
          <span className="toc-title">{fmtHex((spec.translated && zhOf(c.anchor)) || c.title, mode)}</span>
          <span className="toc-page">{c.page}</span>
        </div>
      ))}
    </div>
  );
}
