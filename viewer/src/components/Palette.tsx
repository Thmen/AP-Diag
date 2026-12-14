import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Spec } from "../data";
import type { Hit, Jump, SpecSearch } from "../search";
import type { HexMode, Lang } from "../types";

interface Props {
  spec: Spec;
  search: SpecSearch;
  mode: HexMode;
  lang?: Lang;
  initial: string;
  onClose: () => void;
  onJump: (j: Jump, q: string) => void;
  onHit: (h: Hit, q: string) => void;
}

const KIND: Record<Jump["kind"], string> = {
  service: "服务",
  nrc: "NRC",
  clause: "章节",
  table: "表",
  figure: "图",
  page: "页",
};

/** Example queries per document; each one resolves in that document. */
const EXAMPLES: Record<"uds" | "generic", [string, string, string][]> = {
  uds: [
    ["service", "0x27", "按 SID 跳到服务"],
    ["nrc", "nrc 33", "按编码查 NRC"],
    ["clause", "10.6.2", "按章节号跳转"],
    ["table", "table 23", "按表号跳转（图用 fig）"],
    ["page", "p 120", "跳到 PDF 页"],
    ["text", "seed key", "全文搜索"],
  ],
  generic: [
    ["clause", "6.2.1", "按章节号跳转"],
    ["table", "table 5", "按表号跳转（图用 fig）"],
    ["page", "p 30", "跳到 PDF 页"],
    ["text", "routing activation", "全文搜索"],
  ],
};
const TEXT_KIND = "全文";
const RECENT_MAX = 6;

const recentKey = (spec: Spec) => `viewer.recent.${spec.data.meta.id}`;
function loadRecent(spec: Spec): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(recentKey(spec)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function saveRecent(spec: Spec, q: string) {
  const t = q.trim();
  if (!t) return;
  const next = [t, ...loadRecent(spec).filter((x) => x !== t)].slice(0, RECENT_MAX);
  localStorage.setItem(recentKey(spec), JSON.stringify(next));
}

interface Suggestion {
  q: string;
  kind: string;
  kindClass: string;
  note?: string;
}

export function Palette({ spec, search, mode, lang, initial, onClose, onJump, onHit }: Props) {
  const [q, setQ] = useState(initial);
  const [sel, setSel] = useState(0);
  const [recent, setRecent] = useState(() => loadRecent(spec));
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const uds = spec.data.services.length > 0;

  useEffect(() => {
    input.current?.select();
  }, []);

  const empty = !q.trim();
  const { jumps, hits, ms } = useMemo(() => {
    const t0 = performance.now();
    const jumps = search.jumps(q, mode);
    const hits = search.search(q, mode);
    return { jumps, hits, ms: performance.now() - t0 };
  }, [q, mode, lang, search]);
  const terms = useMemo(() => search.highlightTerms(q).map((t) => t.replace(/\u2081\u2086$/, "")), [q, search]);

  const recentItems: Suggestion[] = recent.map((r) => ({ q: r, kind: "最近", kindClass: "k-recent" }));
  const exampleItems: Suggestion[] = EXAMPLES[uds ? "uds" : "generic"]
    .filter(([, ex]) => !recent.includes(ex))
    .map(([k, ex, note]) => ({ q: ex, kind: k === "text" ? TEXT_KIND : KIND[k as Jump["kind"]], kindClass: `k-${k}`, note }));
  const suggestions = empty ? [...recentItems, ...exampleItems] : [];
  const total = empty ? suggestions.length : jumps.length + hits.length;

  useEffect(() => {
    setSel(0);
    list.current?.scrollTo({ top: 0 });
  }, [q]);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const fill = (text: string) => {
    setQ(text);
    input.current?.focus();
  };
  const pick = (i: number) => {
    if (i < 0 || i >= total) return;
    if (empty) return fill(suggestions[i].q);
    saveRecent(spec, q);
    if (i < jumps.length) onJump(jumps[i], q);
    else onHit(hits[i - jumps.length], q);
  };
  /** The browser re-sends mousemove when the list changes under a still pointer; only a real move selects. */
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const item = (i: number, className: string) => ({
    "data-i": i,
    className: `palette-item ${className}${sel === i ? " sel" : ""}`,
    onMouseMove: (e: React.MouseEvent) => {
      const last = pointer.current;
      pointer.current = { x: e.clientX, y: e.clientY };
      if (last && (last.x !== e.clientX || last.y !== e.clientY) && sel !== i) setSel(i);
    },
    onClick: () => pick(i),
  });

  /** Chapter number, the second level (for UDS, the service), then the direct parent. */
  const pathOf = (id: string) => {
    const up = spec.ancestors(id);
    const parts = up.length > 3 ? [up[0], up[1], null, up[up.length - 1]] : up;
    return parts.map((n, k) => (
      <span key={n?.id ?? "gap"} className="pi-crumb">
        {k > 0 && <span className="pi-sep">›</span>}
        {n === null ? (
          <span className="pi-gap">…</span>
        ) : (
          <span className="pi-crumb-t" title={spec.label(n, mode)}>
            {k === 0 && up.length > 1 && n.num ? n.num : spec.label(n, mode)}
          </span>
        )}
      </span>
    ));
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="搜索或跳转" onMouseDown={(e) => e.stopPropagation()}>
        <div className="pal-input">
          <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
            <circle cx="7" cy="7" r="4.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.2 10.2 L13.2 13.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={input}
            value={q}
            aria-label="搜索内容"
            placeholder={uds ? "搜索全文，或输入 SID / NRC / 章节号 / 表号 / 页码直接跳转" : "搜索全文，或输入章节号 / 表号 / 页码直接跳转"}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.max(0, Math.min(total - 1, s + 1)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(0, s - 1));
              } else if (e.key === "Enter") pick(sel);
            }}
          />
          {q && (
            <button className="pal-clear" title="清除" aria-label="清除" onClick={() => fill("")}>
              ×
            </button>
          )}
          <kbd>Esc</kbd>
        </div>

        <div className="palette-list" ref={list}>
          {empty && recentItems.length > 0 && (
            <div className="palette-group">
              最近搜索
              <button
                className="link pal-group-act"
                onClick={() => {
                  localStorage.removeItem(recentKey(spec));
                  setRecent([]);
                  input.current?.focus();
                }}
              >
                清空
              </button>
            </div>
          )}
          {empty &&
            suggestions.map((s, i) => (
              <div key={`${s.kind}:${s.q}`}>
                {i === recentItems.length && <div className="palette-group">可以这样搜</div>}
                <div {...item(i, "suggest")}>
                  <span className={`kind ${s.kindClass}`}>{s.kind}</span>
                  <span className="pi-q">{s.q}</span>
                  {s.note && <span className="muted pi-note">{s.note}</span>}
                </div>
              </div>
            ))}

          {jumps.length > 0 && <div className="palette-group">直接跳转</div>}
          {jumps.map((j, i) => (
            <div key={`j${i}`} {...item(i, "jump")}>
              <span className={`kind k-${j.kind}`}>{KIND[j.kind]}</span>
              <span className="pi-label">{j.label}</span>
              {j.detail && <span className="muted pi-detail">{j.detail}</span>}
              <span className="pi-enter" aria-hidden="true">
                ↵
              </span>
            </div>
          ))}
          {hits.length > 0 && <div className="palette-group">全文匹配（{hits.length >= 40 ? `前 ${hits.length}` : hits.length} 个章节）</div>}
          {hits.map((h, k) => {
            const i = jumps.length + k;
            const path = pathOf(h.id);
            return (
              <div key={h.id} {...item(i, "hit")}>
                {path.length > 0 && <div className="pi-path">{path}</div>}
                <div className="pi-head">
                  <span className="pi-label">{mark(h.label, terms)}</span>
                  <span className="pi-page">p.{h.page}</span>
                </div>
                <div className="pi-snip">{mark(h.snippet, terms)}</div>
              </div>
            );
          })}
          {!empty && q.trim().length < 2 && jumps.length === 0 && <div className="muted pad">再多输入一个字符开始全文搜索</div>}
          {q.trim().length >= 2 && total === 0 && <div className="muted pad">没有匹配结果。可以换个说法，或用英文原文术语搜索。</div>}
        </div>

        <div className="palette-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择
          </span>
          <span>
            <kbd>Enter</kbd> {empty ? "填入" : "打开"}
          </span>
          <span>
            <kbd>Esc</kbd> 关闭
          </span>
          {!empty && total > 0 && (
            <span className="pal-stat">
              {total} 项 · {ms.toFixed(1)} ms
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function mark(text: string, terms: string[]): ReactNode {
  const ts = terms.filter((t) => t.length >= 2);
  if (!ts.length) return text;
  const re = new RegExp(`(${ts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}
