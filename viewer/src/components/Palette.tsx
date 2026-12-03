import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Hit, Jump, SpecSearch } from "../search";
import type { HexMode, Lang } from "../types";

interface Props {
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

export function Palette({ search, mode, lang, initial, onClose, onJump, onHit }: Props) {
  const [q, setQ] = useState(initial);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    input.current?.select();
  }, []);

  const { jumps, hits, ms } = useMemo(() => {
    const t0 = performance.now();
    const jumps = search.jumps(q, mode);
    const hits = search.search(q, mode);
    return { jumps, hits, ms: performance.now() - t0 };
  }, [q, mode, lang, search]);
  const terms = useMemo(() => search.highlightTerms(q).map((t) => t.replace(/\u2081\u2086$/, "")), [q, search]);
  const total = jumps.length + hits.length;

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const pick = (i: number) => {
    if (i < 0) return;
    if (i < jumps.length) onJump(jumps[i], q);
    else if (hits[i - jumps.length]) onHit(hits[i - jumps.length], q);
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          placeholder="搜索全文，或直接跳转：0x27 · nrc 33 · 10.6.2 · table 23 · p 120 · ReadDTC…"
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
        <div className="palette-list" ref={list}>
          {jumps.length > 0 && <div className="palette-group">直接跳转</div>}
          {jumps.map((j, i) => (
            <div key={`j${i}`} data-i={i} className={`palette-item${sel === i ? " sel" : ""}`} onMouseEnter={() => setSel(i)} onClick={() => pick(i)}>
              <span className={`kind k-${j.kind}`}>{KIND[j.kind]}</span>
              <span className="pi-label">{j.label}</span>
              {j.detail && <span className="muted">{j.detail}</span>}
            </div>
          ))}
          {hits.length > 0 && <div className="palette-group">全文匹配（{hits.length} 个章节）</div>}
          {hits.map((h, k) => {
            const i = jumps.length + k;
            return (
              <div key={h.id} data-i={i} className={`palette-item hit${sel === i ? " sel" : ""}`} onMouseEnter={() => setSel(i)} onClick={() => pick(i)}>
                <div className="pi-head">
                  <span className="pi-label">{h.label}</span>
                  <span className="muted">p.{h.page}</span>
                </div>
                <div className="pi-snip">{mark(h.snippet, terms)}</div>
              </div>
            );
          })}
          {q.trim().length >= 2 && total === 0 && <div className="muted pad">没有匹配结果</div>}
        </div>
        <div className="palette-foot muted">
          ↑↓ 选择 · Enter 打开 · Esc 关闭 {q.trim() && `· ${ms.toFixed(1)} ms`}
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
