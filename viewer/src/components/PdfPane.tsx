import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css";
import { textKey } from "../data";
import type { TextAnchor } from "../types";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

interface Props {
  url: string;
  page: number;
  pageCount: number;
  terms: string[];
  follow: boolean;
  locate: TextAnchor | null;
  onFollow: (v: boolean) => void;
  onPage: (p: number) => void;
  onTextClick: (a: TextAnchor) => void;
}

/** Marks the text-layer spans that cover `text`; returns the first marked span. */
function markPassage(layer: HTMLElement, text: string): HTMLElement | null {
  const spans = [...layer.querySelectorAll<HTMLElement>("span")].filter((s) => s.textContent);
  const starts: number[] = [];
  let concat = "";
  for (const s of spans) {
    starts.push(concat.length);
    concat += textKey(s.textContent ?? "");
  }
  const full = textKey(text);
  let at = -1;
  for (const [a, b] of [[0, 40], [12, 52], [0, 20], [24, 44]]) {
    const sig = full.slice(a, b);
    if (sig.length < 12) continue;
    const i = concat.indexOf(sig);
    if (i >= 0) {
      at = Math.max(0, i - a);
      break;
    }
  }
  if (at < 0) return null;
  const end = at + Math.min(full.length, 900);
  const hit = spans.filter((s, k) => starts[k] + textKey(s.textContent ?? "").length > at && starts[k] < end);
  for (const s of hit) s.classList.add("loc");
  return hit[0] ?? null;
}

export function PdfPane({ url, page, pageCount, terms, follow, locate, onFollow, onPage, onTextClick }: Props) {
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [ms, setMs] = useState<number | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const [pageInput, setPageInput] = useState(String(page));
  const renderedPage = useRef(0);
  const locateRef = useRef(locate);
  locateRef.current = locate;

  const applyLocate = () => {
    const tl = textLayer.current;
    const loc = locateRef.current;
    if (!tl) return;
    for (const s of tl.querySelectorAll(".loc")) s.classList.remove("loc");
    if (loc && loc.page === renderedPage.current) markPassage(tl, loc.text)?.scrollIntoView({ block: "center" });
  };

  useEffect(() => setPageInput(String(page)), [page]);

  useEffect(() => {
    let alive = true;
    const task = pdfjs.getDocument({
      url,
      disableAutoFetch: true,
      disableStream: true,
      rangeChunkSize: 262144,
      verbosity: pdfjs.VerbosityLevel.ERRORS,
    });
    task.promise.then(
      (d) => {
        if (!alive) return;
        setErr(null);
        setDoc(d);
      },
      (e) => alive && setErr(String(e)),
    );
    return () => {
      alive = false;
      void task.destroy();
    };
  }, [url]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth((w) => (Math.abs(w - el.clientWidth) > 24 ? el.clientWidth : w)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!doc || !width || !canvas.current || !textLayer.current) return;
    let cancelled = false;
    let renderTask: ReturnType<pdfjs.PDFPageProxy["render"]> | null = null;
    const t0 = performance.now();
    (async () => {
      const p = await doc.getPage(Math.min(Math.max(1, page), doc.numPages));
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      const scale = ((width - 24) / base.width) * zoom;
      const viewport = p.getViewport({ scale });
      const dpr = window.devicePixelRatio || 1;
      const c = canvas.current!;
      c.width = Math.floor(viewport.width * dpr);
      c.height = Math.floor(viewport.height * dpr);
      c.style.width = `${Math.floor(viewport.width)}px`;
      c.style.height = `${Math.floor(viewport.height)}px`;
      renderTask = p.render({ canvas: c, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      await renderTask.promise;
      if (cancelled) return;
      const tl = textLayer.current!;
      tl.replaceChildren();
      tl.style.setProperty("--scale-factor", String(scale));
      tl.style.setProperty("--total-scale-factor", String(scale));
      const layer = new pdfjs.TextLayer({ textContentSource: p.streamTextContent(), container: tl, viewport });
      await layer.render();
      if (cancelled) return;
      const ts = terms.filter((t) => t.length >= 3 && !/\u2081\u2086$/.test(t)).map((t) => t.toLowerCase());
      if (ts.length)
        for (const span of tl.querySelectorAll("span")) {
          const s = span.textContent?.toLowerCase() ?? "";
          if (ts.some((t) => s.includes(t))) span.classList.add("hl");
        }
      renderedPage.current = page;
      applyLocate();
      setMs(Math.round(performance.now() - t0));
    })().catch((e) => {
      if (!cancelled && !/cancel/i.test(String(e))) setErr(String(e));
    });
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, page, width, zoom, terms]);

  useEffect(() => {
    if (locate && renderedPage.current === locate.page) applyLocate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locate]);

  const go = (p: number) => {
    const next = Math.min(Math.max(1, p), pageCount);
    onPage(next);
    setPageInput(String(next));
  };

  return (
    <div className="pdf">
      <div className="pdf-bar">
        <button onClick={() => go(page - 1)} title="上一页">‹</button>
        <input
          value={pageInput}
          onChange={(e) => setPageInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && go(Number(pageInput) || page)}
          onBlur={() => setPageInput(String(page))}
        />
        <span className="muted">/ {pageCount}</span>
        <button onClick={() => go(page + 1)} title="下一页">›</button>
        <span className="sep" />
        <button onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}>−</button>
        <button onClick={() => setZoom(1)} title="适应宽度">{Math.round(zoom * 100)}%</button>
        <button onClick={() => setZoom((z) => Math.min(3, z + 0.15))}>+</button>
        <span className="sep" />
        <label className="follow" title="滚动阅读区时，PDF 跟随当前章节的起始页">
          <input type="checkbox" checked={follow} onChange={(e) => onFollow(e.target.checked)} /> 跟随
        </label>
        <a className="ext" href={`${url}#page=${page}`} target="_blank" rel="noreferrer" title="用浏览器内置 PDF 阅读器打开">
          ↗
        </a>
      </div>
      <div className="pdf-host" ref={host}>
        {err && <div className="error">PDF 加载失败：{err}</div>}
        {!doc && !err && <div className="muted pad">正在加载 PDF…</div>}
        <div className="pdf-page">
          <canvas ref={canvas} />
          <div
            className="textLayer"
            ref={textLayer}
            title="单击文字：在左侧正文中定位"
            onClick={(e) => {
              if (getSelection()?.toString()) return;
              const span = (e.target as HTMLElement).closest("span");
              if (!span) return;
              let text = span.textContent ?? "";
              for (let s = span.nextElementSibling; s && text.length < 80; s = s.nextElementSibling) text += " " + (s.textContent ?? "");
              onTextClick({ page, text, seq: Date.now() });
            }}
          />
        </div>
        {ms !== null && <div className="muted pdf-ms">渲染 {ms} ms</div>}
      </div>
    </div>
  );
}
