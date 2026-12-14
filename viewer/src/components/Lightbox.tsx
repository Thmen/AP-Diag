import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface LightboxImage {
  src: string;
  caption?: string;
}

interface View {
  s: number;
  x: number;
  y: number;
}

const MIN = 0.05;
const MAX = 12;
const clamp = (s: number) => Math.min(MAX, Math.max(MIN, s));

/** In-page image viewer: wheel zooms around the pointer, drag pans, double-click toggles fit / 2×. */
export function Lightbox({ image, onClose }: { image: LightboxImage; onClose: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  /** `onBg`: pressed on the backdrop; pointer capture retargets the later events, so it is recorded here. */
  const drag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean; onBg: boolean } | null>(null);

  const fit = useCallback((): View | null => {
    const el = stage.current;
    if (!el || !natural) return null;
    const { width: W, height: H } = el.getBoundingClientRect();
    const s = Math.min((W * 0.94) / natural.w, (H * 0.9) / natural.h, 1);
    return { s, x: (W - natural.w * s) / 2, y: (H - natural.h * s) / 2 };
  }, [natural]);

  const reset = useCallback(() => {
    const v = fit();
    if (v) setView(v);
  }, [fit]);
  useEffect(reset, [reset]);

  /** Rescale keeping the stage point (px, py) still; defaults to the stage centre. */
  const zoom = useCallback((to: (s: number) => number, px?: number, py?: number) => {
    const el = stage.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const cx = px ?? r.width / 2;
    const cy = py ?? r.height / 2;
    setView((v) => {
      const s2 = clamp(to(v.s));
      const k = s2 / v.s;
      return { s: s2, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  }, []);
  const zoomBy = useCallback((f: number, px?: number, py?: number) => zoom((s) => s * f, px, py), [zoom]);
  const zoomTo = useCallback((s: number, px?: number, py?: number) => zoom(() => s, px, py), [zoom]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "+" || e.key === "=") zoomBy(1.25);
      else if (e.key === "-") zoomBy(0.8);
      else if (e.key === "0") reset();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [onClose, zoomBy, reset]);

  useEffect(() => {
    addEventListener("resize", reset);
    return () => removeEventListener("resize", reset);
  }, [reset]);

  const pct = Math.round(view.s * 100);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div className="lightbox" role="dialog" aria-label="查看图片" onClick={stop} onMouseOver={stop} onMouseMove={stop}>
      <div
        ref={stage}
        className={`lb-stage${dragging ? " dragging" : ""}`}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const onBg = e.target === e.currentTarget;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y, moved: false, onBg };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.px;
          const dy = e.clientY - d.py;
          if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
          setView((v) => ({ ...v, x: d.x + dx, y: d.y + dy }));
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          setDragging(false);
          if (d && !d.moved && d.onBg) onClose();
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
        }}
        onDoubleClick={(e) => {
          const f = fit();
          if (!f) return;
          const r = e.currentTarget.getBoundingClientRect();
          if (Math.abs(view.s - f.s) < 0.01) zoomTo(Math.max(2, f.s * 2), e.clientX - r.left, e.clientY - r.top);
          else setView(f);
        }}
      >
        <img
          src={image.src}
          alt={image.caption ?? ""}
          draggable={false}
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, visibility: natural ? "visible" : "hidden" }}
        />
      </div>
      <div className="lb-bar" onPointerDown={(e) => e.stopPropagation()}>
        <button title="缩小（-）" onClick={() => zoomBy(0.8)}>
          −
        </button>
        <button className="lb-pct" title="适配窗口（0）" onClick={reset}>
          {pct}%
        </button>
        <button title="放大（+）" onClick={() => zoomBy(1.25)}>
          +
        </button>
        <span className="lb-sep" />
        <button title="原始大小" onClick={() => zoomTo(1)}>
          1:1
        </button>
        <a href={image.src} target="_blank" rel="noreferrer" title="在新标签页打开原图">
          ↗
        </a>
        <span className="lb-sep" />
        <button title="关闭（Esc）" onClick={onClose}>
          ×
        </button>
      </div>
      {image.caption && <div className="lb-caption">{image.caption}</div>}
      <div className="lb-hint">滚轮缩放 · 拖动平移 · 双击放大 / 还原</div>
    </div>,
    document.body,
  );
}

/** The figure caption next to an image in the reader (captions follow the figure, sometimes precede it). */
export function captionOf(img: HTMLImageElement): string | undefined {
  const block = img.closest(".md-body > *");
  if (!block) return undefined;
  const near: (Element | null)[] = [];
  for (let n = block.nextElementSibling, k = 0; n && k < 3; n = n.nextElementSibling, k++) near.push(n);
  near.push(block.previousElementSibling);
  const cap = near.find((n) => n?.classList.contains("caption") && /^(Figure|图)\s/.test(n.textContent ?? ""));
  return cap?.textContent?.trim() || undefined;
}
