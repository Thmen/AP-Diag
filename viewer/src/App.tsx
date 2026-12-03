import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadSpec, textKey, type Spec } from "./data";
import { specFromHash, useRoute } from "./route";
import { SpecSearch } from "./search";
import type { CatalogEntry, HexMode, Lang, Route, TextAnchor } from "./types";
import { SidePanel } from "./components/SidePanel";
import { Reader } from "./components/Reader";
import { PdfPane } from "./components/PdfPane";
import { Palette } from "./components/Palette";
import { Matrix } from "./components/Matrix";
import { AnnProvider, type Annotation } from "./annotations";
import { VisitStats } from "./components/VisitStats";
import { reportVisit } from "./visits";

const DEFAULT_SPEC = "ISO_14229-1-2020";
const FALLBACK: Route = { view: "node", id: "1" };
const MIN_MAIN = 520;
const SIDE_MIN = 220;
const PDF_MIN = 320;

function usePersisted<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    const s = localStorage.getItem(key);
    return s === null ? init : (JSON.parse(s) as T);
  });
  return [
    v,
    (nv: T) => {
      localStorage.setItem(key, JSON.stringify(nv));
      setV(nv);
    },
  ];
}

export default function App() {
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>(null);
  const [specId, setSpecId] = useState(() => specFromHash(location.hash, DEFAULT_SPEC));
  const [spec, setSpec] = useState<Spec | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch("/data/catalog.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { specs: CatalogEntry[] }) => setCatalog(d.specs), () => setCatalog([]));
  }, []);
  useEffect(() => {
    const on = () => setSpecId(specFromHash(location.hash, DEFAULT_SPEC));
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  useEffect(() => {
    let cancel = false;
    setErr(null);
    loadSpec(`/data/${specId}`).then(
      (s) => {
        if (!cancel) setSpec(s);
      },
      (e) => {
        if (!cancel) setErr(String(e));
      },
    );
    return () => {
      cancel = true;
    };
  }, [specId]);
  if (err) return <div className="error pad">{err}（请先运行 pnpm index 生成数据）</div>;
  if (!spec || spec.data.meta.id !== specId) return <div className="muted pad">正在加载规范索引…</div>;
  return (
    <AnnProvider dataset={specId}>
      <Viewer spec={spec} specId={specId} catalog={catalog ?? []} />
    </AnnProvider>
  );
}

function Viewer({ spec, specId, catalog }: { spec: Spec; specId: string; catalog: CatalogEntry[] }) {
  const search = useMemo(() => new SpecSearch(spec), [spec]);
  const [route, go] = useRoute(specId, FALLBACK);
  const entry = catalog.find((c) => c.id === specId);
  const uds = spec.data.services.length > 0;
  const [mode, setMode] = usePersisted<HexMode>("viewer.hex", "0x");
  const [langPref, setLang] = usePersisted<Lang>("viewer.lang", "en");
  const lang: Lang = spec.zh ? langPref : "en";
  spec.lang = lang;
  const [showPdf, setShowPdf] = usePersisted("viewer.pdf", true);
  const [follow, setFollow] = usePersisted("viewer.follow", true);
  const [sideW, setSideW] = usePersisted("viewer.sideW", 320);
  const [pdfW, setPdfW] = usePersisted("viewer.pdfW", 560);
  const [pdfPage, setPdfPage] = useState(1);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [palette, setPalette] = useState<string | null>(null);
  const [locate, setLocate] = useState<TextAnchor | null>(null);
  const [seek, setSeek] = useState<(TextAnchor & { retry?: boolean }) | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [annFocus, setAnnFocus] = useState<{ key: string; seq: number } | null>(null);
  const onAnnFocused = useCallback(() => setAnnFocus(null), []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(t);
  }, [notice]);

  const q = route.view === "node" ? route.q ?? "" : "";
  const terms = useMemo(() => search.highlightTerms(q), [q, search]);
  const nodeId = route.view === "node" && spec.node(route.id) ? route.id : "1";
  const lastNodeId = useRef(nodeId);
  if (route.view === "node") lastNodeId.current = nodeId;
  /** Set before a route change that must leave the PDF on its current page (PDF text → reader jumps). */
  const keepPdfPage = useRef(false);

  const [vw, setVw] = useState(() => innerWidth);
  useEffect(() => {
    const on = () => setVw(innerWidth);
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  const room = vw - (showPdf ? 8 : 4) - MIN_MAIN;
  let sideCol = sideW;
  let pdfCol = showPdf ? pdfW : 0;
  if (showPdf && sideCol + pdfCol > room) pdfCol = Math.max(PDF_MIN, room - sideCol);
  if (sideCol + pdfCol > room) sideCol = Math.max(SIDE_MIN, room - pdfCol);

  useEffect(() => {
    if (route.view !== "node") return;
    if (keepPdfPage.current) {
      keepPdfPage.current = false;
      return;
    }
    const cap = route.anchor ? spec.data.captions.find((c) => c.anchor === route.anchor) : undefined;
    setPdfPage(cap?.page ?? spec.node(nodeId)?.page ?? 1);
  }, [route, nodeId, spec]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette(q);
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        setPalette("");
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [q]);

  const open = useCallback((id: string, anchor?: string) => go({ view: "node", id, anchor }), [go]);
  const onActive = useCallback((id: string) => setActiveId(id), []);
  const followHold = useRef(0);
  const onReadPage = useCallback((p: number) => {
    if (follow && Date.now() > followHold.current) setPdfPage(p);
  }, [follow]);

  const onSeekResult = useCallback(
    (found: boolean) => {
      if (!seek) return;
      if (found) return setSeek(null);
      if (seek.retry) {
        setSeek(null);
        return setNotice("正文中未找到与该处 PDF 文字对应的段落");
      }
      const key = textKey(seek.text).slice(0, 28);
      const covering = spec.data.nodes.filter((n) => n.page <= seek.page && seek.page <= spec.endPage(n.id));
      const best =
        [...covering].reverse().find((n) => textKey(spec.text(n.id)).includes(key)) ??
        [...covering].sort((a, b) => b.level - a.level || b.page - a.page)[0];
      if (!best) return setSeek(null);
      keepPdfPage.current = true;
      go({ view: "node", id: best.id });
      setSeek({ ...seek, retry: true, seq: seek.seq + 1 });
    },
    [seek, spec, go],
  );

  const st = spec.data.meta.stats;
  useEffect(() => {
    document.title = spec.data.meta.short;
  }, [spec]);
  const visitUrl = `${location.pathname}${location.search}${location.hash}` || "/";
  useEffect(() => {
    reportVisit(visitUrl);
  }, [visitUrl]);
  return (
    <div className="app" style={{ gridTemplateColumns: `${sideCol}px 4px minmax(0, 1fr) ${showPdf ? `4px ${pdfCol}px` : ""}` }}>
      <header className="top">
        <div className="brand">
          {catalog.length > 1 ? (
            <select
              className="spec-pick"
              value={specId}
              title={entry?.title ?? spec.data.meta.title}
              aria-label="选择规范"
              onChange={(e) => {
                const id = e.target.value;
                const h = `#/s/${encodeURIComponent(id)}/n/1`;
                if (location.hash !== h) location.hash = h;
              }}
            >
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.short}
                </option>
              ))}
            </select>
          ) : (
            <b>{spec.data.meta.short}</b>
          )}
          <span className="muted"> {entry?.subtitle ?? spec.data.meta.subtitle ?? ""}</span>
        </div>
        <button className="search-btn" title="搜索或跳转" aria-label="搜索或跳转" onClick={() => setPalette(q)}>
          <svg className="search-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.2 10.2 L13.2 13.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <kbd>Ctrl K</kbd>
        </button>
        <div className="seg" title="十六进制显示方式">
          <button className={mode === "0x" ? "on" : ""} onClick={() => setMode("0x")}>
            0x00
          </button>
          <button className={mode === "iso" ? "on" : ""} onClick={() => setMode("iso")}>
            00<sub>16</sub>
          </button>
        </div>
        {spec.zh && (
          <div className="seg" title="正文语言：EN 原文 / 中文（未译段落保留英文）/ 中英对照">
            {(
              [
                ["en", "EN"],
                ["zh", "中文"],
                ["bi", "对照"],
              ] as [Lang, string][]
            ).map(([k, label]) => (
              <button key={k} className={lang === k ? "on" : ""} onClick={() => setLang(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
        {uds && (
          <button className={`tool${route.view === "matrix" ? " on" : ""}`} onClick={() => go(route.view === "matrix" ? { view: "node", id: lastNodeId.current } : { view: "matrix" })}>
            服务×NRC 矩阵
          </button>
        )}
        <button className={`tool${showPdf ? " on" : ""}`} onClick={() => setShowPdf(!showPdf)}>
          PDF 原文
        </button>
      </header>

      <SidePanel
        spec={spec}
        mode={mode}
        lang={lang}
        activeId={route.view === "node" ? activeId : null}
        onOpen={open}
        onAnnotation={(a: Annotation) => {
          setAnnFocus({ key: a.key, seq: Date.now() });
          go({ view: "node", id: a.node });
        }}
      />
      <Splitter value={sideCol} sign={1} min={SIDE_MIN} max={560} onChange={setSideW} />
      <main className="main">
        {uds && route.view === "matrix" ? (
          <Matrix spec={spec} mode={mode} onOpen={open} />
        ) : (
          <Reader
            spec={spec}
            targetId={nodeId}
            nav={route}
            anchor={route.view === "node" ? route.anchor : undefined}
            terms={terms}
            mode={mode}
            lang={lang}
            seek={seek}
            onActive={onActive}
            onReadPage={onReadPage}
            onOpen={open}
            onPdfPage={(p) => {
              setShowPdf(true);
              setPdfPage(p);
            }}
            onLocate={(a) => {
              const page = spec.pageOfText(a.text, a.page);
              followHold.current = Date.now() + 2000;
              setShowPdf(true);
              setPdfPage(page);
              setLocate({ ...a, page });
            }}
            onSeekResult={onSeekResult}
            annFocus={annFocus}
            onAnnFocused={onAnnFocused}
          />
        )}
      </main>
      {showPdf && (
        <>
          <Splitter value={pdfCol} sign={-1} min={PDF_MIN} max={1100} onChange={setPdfW} />
          <PdfPane
            url={spec.pdfUrl}
            page={pdfPage}
            pageCount={spec.data.meta.pageCount}
            terms={terms}
            follow={follow}
            locate={locate}
            onFollow={setFollow}
            onPage={setPdfPage}
            onTextClick={(a) => {
              if (route.view !== "node") {
                keepPdfPage.current = true;
                go({ view: "node", id: nodeId });
              }
              setSeek(a);
            }}
          />
        </>
      )}

      <footer className="foot muted">
        <VisitStats />
        <span className="foot-text">
        来源：{spec.data.meta.pdf}（书签 {st.outlineEntries} 条 → 章节 {st.nodes}）· {spec.data.meta.markdown}（对齐 {st.alignedNodes}/
        {st.nodes}）· 表 {st.tables} / 图 {st.figures} · 生成于 {spec.data.meta.generated.slice(0, 10)}
        {spec.zh &&
          ` · 中文译文：标题 ${spec.zh.stats.titles}/${st.nodes}，正文 ${spec.zh.stats.blocks}/${spec.zh.stats.blocksTotal} 块，已审 ${spec.zh.stats.reviewed ?? 0} 块`}
        {" "}· 正文为机器转换、译文仅供参考，以 PDF 为准 · ISO 授权副本，仅限本机与受控局域网使用，勿暴露公网
        </span>
      </footer>

      {notice && <div className="notice">{notice}</div>}

      {palette !== null && (
        <Palette
          search={search}
          mode={mode}
          lang={lang}
          initial={palette}
          onClose={() => setPalette(null)}
          onJump={(j) => {
            setPalette(null);
            if ("page" in j.target) {
              setShowPdf(true);
              setPdfPage(j.target.page);
            } else go({ view: "node", id: j.target.id, anchor: j.target.anchor });
          }}
          onHit={(h, query) => {
            setPalette(null);
            go({ view: "node", id: h.id, q: query });
          }}
        />
      )}
    </div>
  );
}

function Splitter({ value, sign, min, max, onChange }: { value: number; sign: 1 | -1; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div
      className="splitter"
      onMouseDown={(e) => {
        const x0 = e.clientX;
        const move = (ev: MouseEvent) => onChange(Math.min(max, Math.max(min, value + sign * (ev.clientX - x0))));
        const up = () => {
          removeEventListener("mousemove", move);
          removeEventListener("mouseup", up);
          document.body.classList.remove("dragging");
        };
        document.body.classList.add("dragging");
        addEventListener("mousemove", move);
        addEventListener("mouseup", up);
      }}
    />
  );
}
