import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadSpec, textKey, type Spec } from "./data";
import { specFromHash, useRoute } from "./route";
import { SpecSearch } from "./search";
import type { CatalogEntry, HexMode, Lang, Route, TextAnchor } from "./types";
import { SidePanel } from "./components/SidePanel";
import { Reader } from "./components/Reader";
import { PdfPane } from "./components/PdfPane";
import { Palette } from "./components/Palette";
import { summariesOf } from "./components/Summaries";
import { SpecPicker } from "./components/SpecPicker";
import { AnnProvider, useAnnotations, type Annotation } from "./annotations";
import { VisitStats } from "./components/VisitStats";
import { Banner } from "./components/Banner";
import { reportVisit } from "./visits";

const AdminPanel = lazy(() => import("./components/AdminPanel"));
const isAdminHash = () => /^#\/admin(\/|$)/.test(location.hash);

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
  const [admin, setAdmin] = useState(isAdminHash);
  useEffect(() => {
    const on = () => setAdmin(isAdminHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return (
    <>
      <Banner />
      {admin ? (
        <Suspense fallback={<div className="muted pad">正在加载管理面板…</div>}>
          <AdminPanel />
        </Suspense>
      ) : (
        <SpecApp />
      )}
    </>
  );
}

function SpecApp() {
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
  const ready = !!spec;
  useEffect(() => {
    if (!ready || !catalog) return;
    const id = setTimeout(() => {
      for (const c of catalog) loadSpec(`/data/${c.id}`).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(id);
  }, [ready, catalog]);
  if (err) return <div className="error pad">{err}（请先运行 pnpm index 生成数据）</div>;
  if (!spec) return <div className="muted pad">正在加载规范索引…</div>;
  const shown = spec.data.meta.id;
  return (
    <>
      {shown !== specId && <div className="spec-loading" role="progressbar" aria-label="正在加载规范" />}
      <AnnProvider dataset={shown} key={shown}>
        <Viewer spec={spec} specId={shown} pending={specId} catalog={catalog ?? []} />
      </AnnProvider>
    </>
  );
}

function Viewer({ spec, specId, pending, catalog }: { spec: Spec; specId: string; pending: string; catalog: CatalogEntry[] }) {
  const search = SpecSearch.of(spec);
  const [route, go] = useRoute(specId, FALLBACK);
  const entry = catalog.find((c) => c.id === specId);
  const [mode, setMode] = usePersisted<HexMode>("viewer.hex", "0x");
  const [langPref, setLang] = usePersisted<Lang>("viewer.lang", "en");
  const lang: Lang = spec.zh ? langPref : "en";
  spec.lang = lang;
  const [showPdf, setShowPdf] = usePersisted("viewer.pdf", true);
  const [showSide, setShowSide] = usePersisted("viewer.side", true);
  const [follow, setFollow] = usePersisted("viewer.follow", true);
  const [theme, setTheme] = usePersisted<"light" | "dark">("viewer.theme", document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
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
  const summary = route.view === "summary" ? summariesOf(spec).find((s) => s.id === route.id) : undefined;
  /** Set before a route change that must leave the PDF on its current page (PDF text → reader jumps). */
  const keepPdfPage = useRef(false);

  const [vw, setVw] = useState(() => innerWidth);
  useEffect(() => {
    const on = () => setVw(innerWidth);
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  const room = vw - (showSide ? 4 : 0) - (showPdf ? 4 : 0) - MIN_MAIN;
  let sideCol = showSide ? sideW : 0;
  let pdfCol = showPdf ? pdfW : 0;
  if (showPdf && sideCol + pdfCol > room) pdfCol = Math.max(PDF_MIN, room - sideCol);
  if (showSide && sideCol + pdfCol > room) sideCol = Math.max(SIDE_MIN, room - pdfCol);
  const langOff = !!summary && !summary.translated;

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
    <div className="app" style={{ gridTemplateColumns: `${showSide ? `${sideCol}px 4px ` : ""}minmax(0, 1fr)${showPdf ? ` 4px ${pdfCol}px` : ""}` }}>
      <header className="top" style={{ "--side-col": showSide ? `${sideCol + 4}px` : "auto" } as React.CSSProperties}>
        <div className="top-left">
          <button
            className={`icon-btn${showSide ? " on" : ""}`}
            title={showSide ? "收起侧栏" : "展开侧栏"}
            aria-label="侧栏"
            aria-pressed={showSide}
            onClick={() => setShowSide(!showSide)}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <path d="M6 2.75v10.5" stroke="currentColor" strokeWidth="1.4" />
              {showSide && <rect x="2.5" y="3.5" width="3.5" height="9" rx="1" fill="currentColor" opacity="0.35" />}
            </svg>
          </button>
          <SpecPicker
            catalog={catalog}
            value={pending}
            fallback={{ short: spec.data.meta.short, subtitle: entry?.subtitle ?? spec.data.meta.subtitle, title: entry?.title ?? spec.data.meta.title }}
            onPick={(id) => {
              const h = `#/s/${encodeURIComponent(id)}/n/1`;
              if (location.hash !== h) location.hash = h;
            }}
          />
        </div>
        <div className="top-center">
          <button className="search-btn" title="搜索或跳转（Ctrl K 或 /）" aria-label="搜索或跳转" onClick={() => setPalette(q)}>
            <svg className="search-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <circle cx="7" cy="7" r="4.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10.2 10.2 L13.2 13.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="search-hint">
              搜索全文，或跳转 {spec.data.services.length ? "0x27 · 10.4.1 · 表 23" : "6.2.1 · 表 5 · p 30"}
            </span>
            <kbd>Ctrl K</kbd>
          </button>
        </div>
        <div className="top-right">
          <div className="seg" title="十六进制写法：0x27 或 27₁₆">
            <span className="seg-label">HEX</span>
            <button className={mode === "0x" ? "on" : ""} onClick={() => setMode("0x")}>
              0x00
            </button>
            <button className={mode === "iso" ? "on" : ""} onClick={() => setMode("iso")}>
              00<sub>16</sub>
            </button>
          </div>
          {spec.zh && (
            <div className={`seg${langOff ? " off" : ""}`} title={langOff ? "本页没有译文" : "正文语言：EN 原文 / 中文（未译段落保留英文）/ 中英对照"}>
              <span className="seg-label">语言</span>
              {(
                [
                  ["en", "EN"],
                  ["zh", "中文"],
                  ["bi", "对照"],
                ] as [Lang, string][]
              ).map(([k, label]) => (
                <button key={k} className={lang === k ? "on" : ""} disabled={langOff} onClick={() => setLang(k)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <button
            className="icon-btn"
            title={theme === "dark" ? "切换到亮色模式" : "切换到暗色模式"}
            aria-label="暗色模式"
            aria-pressed={theme === "dark"}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? (
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.4" />
                <path
                  d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M13.5 9.6A5.6 5.6 0 0 1 6.4 2.5a5.6 5.6 0 1 0 7.1 7.1Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              </svg>
            )}
          </button>
          <span className="top-sep" />
          <button
            className={`icon-btn${showPdf ? " on" : ""}`}
            title={showPdf ? "收起 PDF 原文" : "显示 PDF 原文"}
            aria-label="PDF 原文"
            aria-pressed={showPdf}
            onClick={() => setShowPdf(!showPdf)}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <path d="M10 2.75v10.5" stroke="currentColor" strokeWidth="1.4" />
              {showPdf && <rect x="10" y="3.5" width="3.5" height="9" rx="1" fill="currentColor" opacity="0.35" />}
            </svg>
            <span>PDF</span>
          </button>
        </div>
      </header>

      <SidePanel
        hidden={!showSide}
        spec={spec}
        mode={mode}
        lang={lang}
        activeId={route.view === "node" ? activeId : null}
        summary={summary?.id}
        onOpen={open}
        onSummary={(id) => go({ view: "summary", id })}
        onAnnotation={(a: Annotation) => {
          setAnnFocus({ key: a.key, seq: Date.now() });
          go({ view: "node", id: a.node });
        }}
      />
      {showSide && <Splitter value={sideCol} sign={1} min={SIDE_MIN} max={560} onChange={setSideW} />}
      <main className="main">
        {summary ? (
          <summary.page spec={spec} mode={mode} onOpen={open} />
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
        <div className="foot-left">
          <AdminLink />
          <span
            className="foot-text"
            title={[
              `来源：${spec.data.meta.pdf}（书签 ${st.outlineEntries} 条 → 章节 ${st.nodes}）`,
              `正文：${spec.data.meta.markdown}（对齐 ${st.alignedNodes}/${st.nodes}）`,
              `表 ${st.tables} / 图 ${st.figures}`,
              ...(spec.zh
                ? [`中文译文：标题 ${spec.zh.stats.titles}/${st.nodes}，正文 ${spec.zh.stats.blocks}/${spec.zh.stats.blocksTotal} 块，已审 ${spec.zh.stats.reviewed ?? 0} 块`]
                : []),
            ].join("\n")}
          >
            {import.meta.env.VITE_VIEWER_VERSION} · 数据生成于 {spec.data.meta.generated.slice(0, 10)} · 以 PDF 为准，译文仅供参考
          </span>
        </div>
        <VisitStats />
      </footer>

      {notice && <div className="notice">{notice}</div>}

      {palette !== null && (
        <Palette
          spec={spec}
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

/** Footer entry to the admin panel: a shield left of the version line, filled once an admin token is in use. */
function AdminLink() {
  const ann = useAnnotations();
  const admin = ann.me?.role === "admin" ? ann.me : null;
  const title = admin ? `管理面板 · 已登录：${admin.holder ?? admin.label}（${admin.group}）` : "管理面板（需要管理员口令）";
  return (
    <a className={`foot-admin${admin ? " on" : ""}`} href="#/admin" title={title} aria-label={title}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path
          d="M8 1.7 13.3 3.9v4c0 3.1-2.2 5.5-5.3 6.4-3.1-.9-5.3-3.3-5.3-6.4v-4Z"
          fill="currentColor"
          fillOpacity={admin ? 0.16 : 0}
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        {admin && <path d="m5.6 8 1.7 1.7 3.1-3.3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    </a>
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
