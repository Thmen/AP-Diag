import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const fmtNum = (n: number) => n.toLocaleString("zh-CN");
const pctOf = (v: number, total: number) => (total ? `${((100 * v) / total).toFixed(v === total || v === 0 ? 0 : 1)}%` : "0%");

/** Width of an element, kept up to date (charts draw in real pixels so text is never stretched). */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Re-run `fn` every `ms` while mounted. */
export function useInterval(fn: () => void, ms: number) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    const t = setInterval(() => saved.current(), ms);
    return () => clearInterval(t);
  }, [ms]);
}

// --------------------------------------------------------------------------- controls

/** Dark segmented control (page-level choices such as the period). */
export function Segmented<K extends string | number>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="sg">
      {options.map((o) => (
        <button key={o.key} className={o.key === value ? "on" : ""} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Light pill tabs inside a card; a single option is just the card title. */
export function Tabs<K extends string>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  if (options.length === 1) return <h3>{options[0].label}</h3>;
  return (
    <div className="pills">
      {options.map((o) => (
        <button key={o.key} className={o.key === value ? "on" : ""} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------- bar chart

const TICKS = 3;

/** Axis top: TICKS equal whole-number steps. */
function niceMax(v: number): number {
  const raw = Math.max(1, v / TICKS);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  return Math.max(1, Math.ceil(step)) * TICKS;
}

export interface Series {
  key: string;
  label: string;
  color: string;
  values: number[];
}

/** Stacked vertical bars with a hover readout; `labels` are the x-axis ticks (dates or HH:MM). */
export function BarChart({ labels, series, height = 200, tipTitle }: { labels: string[]; series: Series[]; height?: number; tipTitle?: (i: number) => string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const pad = { l: 30, r: 4, t: 8, b: 22 };
  const w = Math.max(0, width - pad.l - pad.r);
  const h = height - pad.t - pad.b;
  const totals = labels.map((_, i) => series.reduce((s, x) => s + x.values[i], 0));
  const max = niceMax(Math.max(0, ...totals));
  const slot = n ? w / n : 0;
  const bw = Math.max(1, Math.min(28, slot * 0.62));
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 64))));
  const y = (v: number) => pad.t + h - (v / max) * h;

  return (
    <div ref={ref} className="bc" style={{ height }} onMouseLeave={() => setHover(null)}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          onMouseMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const i = Math.floor((e.clientX - box.left - pad.l) / slot);
            setHover(i >= 0 && i < n ? i : null);
          }}
        >
          {Array.from({ length: TICKS + 1 }, (_, k) => (k * max) / TICKS).map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={pad.l + w} y1={y(t)} y2={y(t)} className="bc-grid" />
              <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="bc-axis">
                {t >= 10_000 ? `${t / 10_000}万` : fmtNum(t)}
              </text>
            </g>
          ))}
          {labels.map((_, i) => {
            const x0 = pad.l + i * slot + (slot - bw) / 2;
            let acc = 0;
            return (
              <g key={i} opacity={hover === null || hover === i ? 1 : 0.6}>
                {series.map((s) => {
                  const v = s.values[i];
                  if (!v) return null;
                  const top = y(acc + v);
                  const hgt = y(acc) - top;
                  acc += v;
                  return <rect key={s.key} x={x0} y={top} width={bw} height={Math.max(1, hgt)} rx={Math.min(2, bw / 3)} style={{ fill: s.color }} />;
                })}
              </g>
            );
          })}
          {labels.map((d, i) =>
            i % every === 0 ? (
              <text key={d + i} x={pad.l + i * slot + slot / 2} y={height - 5} textAnchor={i === 0 ? "start" : "middle"} className="bc-axis">
                {d}
              </text>
            ) : null,
          )}
        </svg>
      )}
      {hover !== null && width > 0 && (
        <div className="bc-tip" style={{ left: Math.min(width - 160, Math.max(0, pad.l + hover * slot + slot + 6)) }}>
          <div className="bc-tip-t">{tipTitle ? tipTitle(hover) : labels[hover]}</div>
          {series.map((s) => (
            <div key={s.key}>
              <i style={{ background: s.color }} />
              {s.label}
              <b>{fmtNum(s.values[hover])}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Legend line under a chart: colour, name, period total. */
export function Legend({ series }: { series: Series[] }) {
  return (
    <div className="legend">
      {series.map((s) => (
        <span key={s.key}>
          <i style={{ background: s.color }} />
          {s.label}
          <b>{fmtNum(s.values.reduce((a, b) => a + b, 0))}</b>
        </span>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------- composition and ranks

export interface Part {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** One stacked horizontal bar plus a legend table with counts and shares. */
export function Composition({ parts }: { parts: Part[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div className="comp">
      <div className="comp-bar">
        {total === 0 && <span className="comp-empty" />}
        {parts.map((p) => (p.value ? <span key={p.key} style={{ flexGrow: p.value, background: p.color }} title={`${p.label} ${p.value}`} /> : null))}
      </div>
      <table className="comp-legend">
        <tbody>
          {parts.map((p) => (
            <tr key={p.key}>
              <td>
                <i style={{ background: p.color }} />
                {p.label}
              </td>
              <td className="n">{fmtNum(p.value)}</td>
              <td className="p">{pctOf(p.value, total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface Rank {
  key: string;
  label: ReactNode;
  value: number;
  /** Extra text after the label (muted). */
  hint?: ReactNode;
  mono?: boolean;
  onClick?: () => void;
}

/**
 * Ranked rows with the share drawn as the row background (count and percentage on the right).
 * Longer lists show the first `limit` until expanded.
 */
export function RankList({ items, column, empty = "暂无数据", limit = 10, tint = "teal", showPct = true }: { items: Rank[]; column: string; empty?: string; limit?: number; tint?: "teal" | "navy" | "amber"; showPct?: boolean }) {
  const [all, setAll] = useState(false);
  const total = items.reduce((s, r) => s + r.value, 0);
  const max = Math.max(1, ...items.map((r) => r.value));
  const shown = all ? items : items.slice(0, limit);
  return (
    <div className="rank">
      <div className="rank-head">
        <span />
        <span>{column}</span>
      </div>
      {!items.length && <div className="rank-empty">{empty}</div>}
      {shown.map((r) => (
        <div key={r.key} className={`rank-row${r.onClick ? " click" : ""}`} onClick={r.onClick}>
          <span className={`rank-fill ${tint}`} style={{ width: `${Math.max(2, (100 * r.value) / max)}%` }} />
          <span className={`rank-label${r.mono ? " mono" : ""}`}>
            {r.label}
            {r.hint && <span className="rank-hint"> {r.hint}</span>}
          </span>
          <span className="rank-n">{fmtNum(r.value)}</span>
          {showPct && <span className="rank-p">{pctOf(r.value, total)}</span>}
        </div>
      ))}
      {items.length > limit && (
        <button className="rank-more" onClick={() => setAll(!all)}>
          {all ? "收起" : `显示全部 ${items.length} 项`}
        </button>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- heatmap, meter

const WEEK = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

/** Hour × weekday grid (China time). */
export function Heatmap({ grid, color, unit }: { grid: number[][]; color: string; unit: string }) {
  const max = Math.max(1, ...grid.flat());
  const total = grid.flat().reduce((a, b) => a + b, 0);
  const byHour = Array.from({ length: 24 }, (_, hr) => grid.reduce((s, row) => s + row[hr], 0));
  const peak = byHour.indexOf(Math.max(...byHour));
  return (
    <div className="heat">
      <div className="heat-grid">
        <span />
        {Array.from({ length: 24 }, (_, hr) => (
          <span key={hr} className="heat-hour">
            {hr % 3 === 0 ? String(hr).padStart(2, "0") : ""}
          </span>
        ))}
        {grid.map((row, d) => (
          <Fragment key={d}>
            <span className="heat-day">{WEEK[d]}</span>
            {row.map((v, hr) => (
              <span
                key={hr}
                className="heat-cell"
                title={`${WEEK[d]} ${hr}:00–${hr + 1}:00　${v} ${unit}`}
                style={{ background: v ? `color-mix(in srgb, ${color} ${Math.round(15 + (85 * v) / max)}%, transparent)` : undefined }}
              />
            ))}
          </Fragment>
        ))}
      </div>
      <div className="heat-note">
        共 <b>{fmtNum(total)}</b> {unit}
        {total > 0 && (
          <>
            ，最忙 <b>{String(peak).padStart(2, "0")}:00–{String(peak + 1).padStart(2, "0")}:00</b>
          </>
        )}
      </div>
    </div>
  );
}

/** Thin inline bar for table cells (e.g. today's quota use). */
export function Meter({ value, max, warn = 0.8 }: { value: number; max: number; warn?: number }) {
  const f = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <span className="meter" title={`${fmtNum(value)} / ${fmtNum(max)}`}>
      <span style={{ width: `${f * 100}%`, background: f >= warn ? "#dc2626" : f >= 0.5 ? "#f59e0b" : "#2dd4bf" }} />
    </span>
  );
}
