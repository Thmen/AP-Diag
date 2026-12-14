import { rebuildCode } from "./code";
import { glossaryRegex } from "./hast";
import type { BlockMeta, Caption, HexMode, Lang, Nrc, Service, SpecData, SpecNode, StoredIndex, StoredNode, StoredText, ZhData } from "./types";

export const SUB16 = "\u2081\u2086";
const HEX_RE = /([0-9A-F]{2,8})\u2081\u2086/g;

export function fmtHex(s: string, mode: HexMode): string {
  return mode === "0x" ? s.replace(HEX_RE, "0x$1") : s;
}

export function specUrl(repoRelative: string): string {
  return "/spec/" + repoRelative.replace(/^autosar\/dm\//, "").split("/").map(encodeURIComponent).join("/");
}

/** Comparable key for matching the same passage in rendered Markdown and the PDF text layer. */
export function textKey(s: string): string {
  return s
    .replace(/0x([0-9a-f]{2,8})/gi, "$116")
    .replace(/\u2081\u2086/g, "16")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export interface GlossaryEntry {
  kind: "term" | "abbr" | "nrc" | "service";
  title: string;
  body: string;
  titleZh?: string;
  bodyZh?: string;
  target: { id: string; anchor?: string };
}

const PG_RE = /^<div class="pg"/;
const CAPTION_RE = /<p class="caption" id="([^"]+)">(Table|Figure)\s+([\w.]+)\s+[—–-]\s*[\s\S]*?<\/p>/g;

const GENERIC_TERMS = new Set(["record", "security", "server", "client", "tester"]);

export function plainText(md: string): string {
  return md
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/[*_`|#>]+/g, " ")
    .replace(/&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const decodeEntities = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/**
 * Entries of a symbols / abbreviations list in clause 4: a two-column HTML table, or `TOKEN meaning` per line
 * joined with Markdown hard breaks.
 */
function abbrRows(md: string): [string, string][] | null {
  const s = md.trim();
  if (s.startsWith("<table")) {
    const trs = s.match(/<tr>[\s\S]*?<\/tr>/g) ?? [];
    const rows = trs.map((tr) => [...tr.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => decodeEntities(m[1].trim())));
    return rows.length >= 3 && rows.every((r) => r.length === 2 && r[0]) ? rows.map((r) => [r[0], r[1]]) : null;
  }
  const lines = md.split("\n");
  if (lines.length < 3 || !lines.slice(0, -1).every((l) => / {2,}$/.test(l))) return null;
  const rows = lines.map((l) => /^(\S+)\s+(\S.*?)\s*$/.exec(l));
  return rows.every(Boolean) ? rows.map((m) => [m![1], m![2]]) : null;
}

const cellHtml = (s: string) =>
  s
    .replace(/\\([\\`*_{}[\]()#+\-.!|<>~])/g, "$1")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/**
 * The line-per-entry abbreviations block as a table: two columns for one language, three for bilingual.
 * Null when the block is not such a list, or the translation does not line up entry by entry.
 */
function abbrTable(
  en: string,
  zh: string | undefined,
  lang: Lang,
  first: string,
  rowPages: (rows: string[]) => number[] | null,
): string | null {
  const er = abbrRows(en);
  if (!er) return null;
  const pages = rowPages(er.map(([t, m]) => `${t} ${m}`));
  let rows: string[][] = er;
  let head = [first, "含义"];
  if (zh !== undefined && lang !== "en") {
    const zr = abbrRows(zh);
    if (!zr || zr.length !== er.length || zr.some(([t], i) => cellHtml(t) !== cellHtml(er[i][0]))) return null;
    if (lang === "zh") rows = zr;
    else {
      head = [first, "英文", "中文"];
      // The Chinese line repeats the English expansion in brackets; the English column already shows it.
      rows = er.map(([t, e], i) => {
        const z = zr[i][1];
        const m = /^(.*?)（([^（）]+)）$/.exec(z);
        return [t, e, m && e.toLowerCase().startsWith(m[2].toLowerCase()) ? m[1] : z];
      });
    }
  }
  const tr = (cells: string[], tag: string, page?: number) =>
    `<tr${page ? ` data-page="${page}"` : ""}>${cells.map((c) => `<${tag}>${cellHtml(c)}</${tag}>`).join("")}</tr>`;
  const body = rows.map((r, i) => tr(r, "td", pages && pages[i] !== pages[i - 1] ? pages[i] : undefined)).join("");
  return `<table class="abbr-table"><thead>${tr(head, "th")}</thead><tbody>${body}</tbody></table>`;
}

export class Spec {
  readonly data: SpecData;
  readonly byId = new Map<string, SpecNode>();
  readonly order: string[];
  readonly roots: string[];
  readonly captionById = new Map<string, Caption>();
  readonly serviceBySid = new Map<string, Service>();
  readonly serviceByNode = new Map<string, Service>();
  readonly nrcByCode = new Map<string, Nrc>();
  readonly pdfUrl: string;
  readonly mdBase: string;
  readonly glossary = new Map<string, GlossaryEntry>();
  readonly zh: ZhData | null;
  /** Translation memory directory of this document (relative to the repository), for reviewer info. */
  readonly memory: string = "viewer/i18n";
  /** Current reading language; set by the app shell before rendering. */
  lang: Lang = "en";
  private textCache = new Map<string, string>();

  constructor(data: SpecData, zh: ZhData | null = null, memory = "viewer/i18n") {
    this.zh = zh;
    this.data = data;
    this.memory = memory;
    this.order = data.nodes.map((n) => n.id);
    for (const n of data.nodes) this.byId.set(n.id, n);
    this.roots = data.nodes.filter((n) => !n.parent).map((n) => n.id);
    for (const c of data.captions) this.captionById.set(c.id, c);
    for (const s of data.services) {
      this.serviceBySid.set(s.sid, s);
      this.serviceByNode.set(s.node, s);
    }
    for (const n of data.nrcs) if (!n.end) this.nrcByCode.set(n.code, n);
    this.pdfUrl = specUrl(data.meta.pdf);
    this.mdBase = specUrl(data.meta.markdown).replace(/[^/]+$/, "");
    this.buildGlossary();
  }

  private _glossaryRe: RegExp | null | undefined;
  get glossaryRe(): RegExp | null {
    if (this._glossaryRe === undefined) this._glossaryRe = glossaryRegex(this.glossary.keys());
    return this._glossaryRe;
  }

  private buildGlossary() {
    const add = (surface: string, e: GlossaryEntry) => {
      if (surface.length >= 2 && !this.glossary.has(surface)) this.glossary.set(surface, e);
    };
    for (const t of this.data.terms ?? []) {
      const e: GlossaryEntry = {
        kind: t.kind,
        title: t.kind === "term" ? `${t.term}${t.alias.length ? ` (${t.alias.join(", ")})` : ""}` : `${t.term} — ${t.def}`,
        body: t.kind === "term" ? t.def : "",
        target: { id: t.ref.includes(".") ? "3" : t.ref },
      };
      const z = this.zh?.terms[t.term];
      if (z) {
        e.titleZh = t.kind === "term" ? `${z.name}（${t.term}）` : `${t.term} — ${z.name}`;
        e.bodyZh = t.kind === "term" ? z.def : z.def === t.def ? "" : z.def;
      }
      if (t.kind === "term" && GENERIC_TERMS.has(t.term)) continue;
      add(t.term, e);
      if (t.kind === "term" && /^[a-z]/.test(t.term)) add(t.term[0].toUpperCase() + t.term.slice(1), e);
      for (const a of t.alias) add(a, e);
      if (z && t.kind === "term" && z.name.length >= 3) add(z.name, e);
    }
    for (const s of this.data.services)
      add(s.name, {
        kind: "service",
        title: `${s.name} — SID ${s.sid}${SUB16}`,
        body: `${s.node} · 正响应 SID ${s.rsid ?? ""}${SUB16} · ${s.subfunctions?.length ?? 0} 个子功能`,
        target: { id: s.node },
      });
    for (const n of this.data.nrcs)
      if (!n.end && /^[a-zA-Z]+[A-Z][a-zA-Z-]+$/.test(n.name))
        add(n.name, {
          kind: "nrc",
          title: `${n.name} — NRC ${n.code}${SUB16} (${n.mnemonic})`,
          body: n.desc.slice(0, 280),
          titleZh: this.zh?.nrcs[n.code] ? `${n.name}（${this.zh.nrcs[n.code]}）— NRC ${n.code}${SUB16}` : undefined,
          target: { id: "A.1", anchor: "tbl-A-1" },
        });
  }

  get translated(): boolean {
    return this.lang !== "en" && !!this.zh;
  }

  title(n: SpecNode): string {
    return (this.translated && this.zh!.titles[n.id]) || n.title;
  }

  nrcZh(code: string): string | undefined {
    return this.zh?.nrcs[code];
  }

  /** Source blocks of a node, in the order the translation keys count them. */
  blocks(id: string): string[] {
    return this.byId.get(id)?.blocks ?? [];
  }

  /** Where a block's translation lives and its review state, for reviewers. */
  blockMeta(id: string, k: number): BlockMeta {
    const m = this.zh?.blockInfo[id]?.[String(k)];
    if (!m) return { key: `${id}#${k}`, hash: null, file: null, reviewed: "", state: "?" };
    return { key: `${id}#${k}`, hash: m[0], file: m[1] ? `${this.memory}/blocks/${m[1]}` : null, reviewed: m[2], state: m[3] };
  }

  /**
   * PDF page of each row of one table, from the row→page runs recorded at build time.
   *
   * `rows` are the rendered row texts in document order. A run marks the row where a new PDF page
   * starts, matched by a prefix of the normalized text, so rows the reader merged or dropped do not
   * shift the mapping. Returns `null` when the table does not span a page break.
   */
  tableRowPages(id: string, k: number, rows: string[]): number[] | null {
    const runs = this.byId.get(id)?.tablePages?.[String(k)];
    if (!runs || runs.length < 2) return null;
    const keys = rows.map((r) => textKey(r));
    const out: number[] = [];
    let page = runs[0][2];
    let at = 0;
    for (let i = 0; i < keys.length; i++) {
      while (at + 1 < runs.length) {
        const [ri, rk] = runs[at + 1];
        // A run is the row a page starts on. The stored row index survives translation (the Chinese
        // table has the same rows), and the row text covers the case where rows were merged or dropped.
        const byIndex = i >= ri;
        const k24 = keys[i].slice(0, 24);
        const byText = !!k24 && (k24.startsWith(rk.slice(0, 24)) || rk.startsWith(k24));
        if (!byIndex && !byText) break;
        at += 1;
        page = runs[at][2];
      }
      out.push(page);
    }
    return page > runs[0][2] ? out : null;
  }

  /**
   * The PDF's `Table N (continued)` mark for block `k` on `page`, or null. The mark belongs to the row
   * the next page starts with; the viewer inserts it there as a full-width note row.
   */
  contNote(id: string, k: number, page: number, lang: string): string | null {
    const hit = this.byId.get(id)?.contNotes?.[String(k)]?.find(([p]) => p === page);
    if (!hit) return null;
    const [kind, num] = hit[1].split(" (")[0].split(" ");
    if (lang === "en") return `${kind} ${num} (continued)`;
    const zh = this.zh?.captions[`${kind === "Table" ? "tbl" : "fig"}-${num.replace(/\./g, "-")}`];
    return `${kind === "Table" ? "表" : "图"} ${num}${zh ? ` — ${zh}` : ""}（续）`;
  }
  enBlockText(id: string, k: number): string {
    return plainText(this.blocks(id)[k] ?? "");
  }

  private zhCaption(md: string, keepId: boolean): string {
    return md.replace(CAPTION_RE, (all, anchor: string, kind: string, num: string) => {
      const zh = this.zh?.captions[anchor];
      if (!zh) return keepId ? all : all.replace(/ id="[^"]+"/, "");
      return `<p class="caption"${keepId ? ` id="${anchor}"` : ""}>${kind === "Table" ? "表" : "图"} ${num} — ${zh}</p>`;
    });
  }

  /**
   * Markdown of a node for the given language. Every content block is preceded by
   * <div class="bk" data-k="i">, so a rendered block can be traced back to its English source block.
   */
  nodeMd(id: string, lang: Lang): string {
    const zh = lang !== "en" ? this.zh?.blocks[id] ?? {} : {};
    const title = this.byId.get(id)?.title ?? "";
    const abbrHead = /^symbols$/i.test(title) ? "符号" : /^abbreviated terms$/i.test(title) ? "缩略语" : /abbreviated terms/i.test(title) ? "符号 / 缩略语" : null;
    return this.blocks(id)
      .map((b, i) => {
        if (PG_RE.test(b) || !b.trim()) return b;
        const marker = `<div class="bk" data-k="${i}"></div>`;
        const t = zh[String(i)];
        const table = abbrHead ? abbrTable(b, t, lang, abbrHead, (rows) => this.tableRowPages(id, i, rows)) : null;
        if (table) return `${marker}\n\n${lang === "zh" && t === undefined ? `<div class="untr">\n\n${table}\n\n</div>` : table}`;
        if (lang === "en") return `${marker}\n\n${b}`;
        const passThrough = /^!\[/.test(b) || /^<p class="caption"[^>]*>[\s\S]*<\/p>$/.test(b.trim());
        if (lang === "zh")
          return `${marker}\n\n${t !== undefined || passThrough ? this.zhCaption(t ?? b, true) : `<div class="untr">\n\n${this.zhCaption(b, true)}\n\n</div>`}`;
        const pair = t !== undefined && t !== b ? `\n\n<div class="zh-pair">\n\n${this.zhCaption(t, false)}\n\n</div>` : "";
        return `${marker}\n\n${b}${pair}`;
      })
      .join("\n\n");
  }

  /** True if at least one block of the node has a real translation (not just reused identifiers). */
  hasZh(id: string): boolean {
    const z = this.zh?.blocks[id];
    if (!z) return false;
    const src = this.blocks(id);
    return Object.entries(z).some(([k, v]) => v !== src[Number(k)]);
  }

  /** True when a block in this node is untranslated or its translation is stale. */
  pendingZh(id: string): boolean {
    const info = this.zh?.blockInfo[id];
    if (!info) return false;
    return Object.values(info).some((m) => m[3] === "u" || m[3] === "x");
  }

  textZh(id: string): string {
    const z = this.zh?.blocks[id];
    return z ? plainText(this.zhCaption(Object.values(z).join("\n\n"), false)) : "";
  }

  node(id: string): SpecNode | undefined {
    return this.byId.get(id);
  }

  ancestors(id: string): SpecNode[] {
    const out: SpecNode[] = [];
    let cur = this.byId.get(id);
    while (cur?.parent) {
      cur = this.byId.get(cur.parent);
      if (cur) out.unshift(cur);
    }
    return out;
  }

  /** Reading unit: a level-1 clause (e.g. 10.2) with all descendants, or the node itself if shallower. */
  unitOf(id: string): SpecNode | undefined {
    const n = this.byId.get(id);
    if (!n) return undefined;
    if (n.level <= 1) return n;
    return this.ancestors(id).find((a) => a.level === 1) ?? n;
  }

  descendants(id: string): SpecNode[] {
    const out: SpecNode[] = [];
    const walk = (nid: string) => {
      for (const c of this.byId.get(nid)?.children ?? []) {
        out.push(this.byId.get(c)!);
        walk(c);
      }
    };
    walk(id);
    return out;
  }

  /** Last page covered by a node (start page of the next node in document order). */
  endPage(id: string): number {
    const idx = this.order.indexOf(id);
    const n = this.byId.get(id)!;
    for (let i = idx + 1; i < this.order.length; i++) {
      const next = this.byId.get(this.order[i])!;
      if (!next.id.startsWith(id + ".")) return Math.max(n.page, next.page);
    }
    return this.data.meta.pageCount;
  }

  private pageKeys: string[] | null = null;

  /** PDF page (near `hint`) whose text layer contains the passage; falls back to `hint`. */
  pageOfText(text: string, hint: number): number {
    this.pageKeys ??= this.data.pages.map(textKey);
    const key = textKey(text);
    for (const sig of [key.slice(0, 40), key.slice(10, 50)]) {
      if (sig.length < 10) continue;
      const p = [hint, hint + 1, hint - 1].find((x) => this.pageKeys![x - 1]?.includes(sig));
      if (p) return p;
    }
    return hint;
  }

  text(id: string): string {
    let t = this.textCache.get(id);
    if (t === undefined) {
      t = plainText(this.byId.get(id)?.md ?? "");
      this.textCache.set(id, t);
    }
    return t;
  }

  label(n: SpecNode, mode: HexMode): string {
    const t = this.title(n);
    return fmtHex(n.num ? `${n.num} ${t}` : t, mode);
  }
}

/** `<Service Name>`-style placeholders in the source text would be parsed as HTML elements by rehype-raw and vanish. */
const STRAY_TAG = /<(?!\/?(?:a|b|br|div|img|p|span|sub|sup|table|tbody|td|th|thead|tr)\b)(?=\/?[A-Za-z])/g;
/** A caption paragraph glued to a pipe table would turn the whole table into one raw HTML block. */
const GLUED_CAPTION = /^(<p class="caption"[^\n]*<\/p>)\n(?![<\n])/gm;
const storedText = (v: StoredText): string =>
  (Array.isArray(v) ? v.join("\n") : v).replace(STRAY_TAG, "&lt;").replace(GLUED_CAPTION, "$1\n\n");

/**
 * The caption index comes from PDF bookmarks, which miss many tables and figures.
 * Fill the gaps from the caption paragraphs in the body, keeping document order.
 */
function completeCaptions(indexed: Caption[], nodes: SpecNode[]): Caption[] {
  const byAnchor = new Map(indexed.map((c) => [c.anchor, c]));
  const out: Caption[] = [];
  const seen = new Set<string>();
  for (const n of nodes) {
    let page = n.page;
    for (const b of n.blocks) {
      const pg = /^<div class="pg" data-page="(\d+)"/.exec(b);
      if (pg) {
        page = Number(pg[1]);
        continue;
      }
      for (const m of b.matchAll(CAPTION_RE)) {
        const [all, anchor, kind, num] = m;
        if (seen.has(anchor)) continue;
        seen.add(anchor);
        const k = kind.toLowerCase() as Caption["kind"];
        const title = all
          .replace(/^<p[^>]*>(?:Table|Figure)\s+[\w.]+\s+[—–-]\s*/, "")
          .replace(/<[^>]+>/g, "")
          .replace(/\\([\\`*_{}[\]()#+\-.!$|])/g, "$1")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&")
          .replace(/\s+/g, " ")
          .trim();
        out.push(byAnchor.get(anchor) ?? { id: `${k}:${num}`, kind: k, num, title, page, node: n.id, anchor, inMarkdown: true });
      }
    }
  }
  for (const c of indexed) if (!seen.has(c.anchor)) out.push(c);
  return out;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`加载 ${url} 失败：HTTP ${res.status}`);
  return (await res.json()) as T;
}

const specs = new Map<string, Promise<Spec>>();

/** Loads a dataset directory once per page session; switching back to a spec reuses the parsed result. */
export function loadSpec(base: string): Promise<Spec> {
  let p = specs.get(base);
  if (!p) {
    p = fetchSpec(base);
    p.catch(() => specs.delete(base));
    specs.set(base, p);
  }
  return p;
}

/** Reads a dataset directory (index.json, pages.json, clauses/*.json; see scripts/iso_viewer_dataset.py). */
async function fetchSpec(base: string): Promise<Spec> {
  const index = await getJson<StoredIndex>(`${base}/index.json`);
  const [pages, chapters] = await Promise.all([
    getJson<{ pages: { page: number; lines: string[] }[] }>(`${base}/pages.json`),
    Promise.all(index.chapters.map((c) => getJson<{ root: string; nodes: StoredNode[] }>(`${base}/${c.file}`))),
  ]);
  const hasZh = !!index.zh;
  const zh: ZhData = { titles: {}, captions: {}, terms: {}, nrcs: {}, blocks: {}, blockInfo: {}, stats: index.zh?.stats ?? {} };
  const nodes: SpecNode[] = [];
  const linesOfPage = new Map(pages.pages.map((p) => [p.page, p.lines]));
  const pageLines = (p: number) => linesOfPage.get(p);
  for (const { titleZh, blocks: stored, ...n } of chapters.flatMap((c) => c.nodes)) {
    if (titleZh) zh.titles[n.id] = titleZh;
    const raw = stored.map((b, k) => {
      if ("page" in b) return `<div class="pg" data-page="${b.page}"></div>`;
      const en = storedText(b.en);
      for (const [anchor, t] of Object.entries(b.captionsZh ?? {})) zh.captions[anchor] = t;
      if (b.state) {
        (zh.blockInfo[n.id] ??= {})[String(k)] = [b.hash ?? "", b.file ?? null, b.reviewed ?? "", b.state];
        if (b.state === "t" && b.zh !== undefined) (zh.blocks[n.id] ??= {})[String(k)] = storedText(b.zh);
        else if (b.state === "s") (zh.blocks[n.id] ??= {})[String(k)] = en;
      }
      return en;
    });
    const blocks = rebuildCode(raw, n.page, pageLines);
    const zhOfNode = zh.blocks[n.id];
    if (zhOfNode) {
      const zhBuilt = rebuildCode(
        raw.map((b, k) => zhOfNode[String(k)] ?? b),
        n.page,
        pageLines,
      );
      for (const k of Object.keys(zhOfNode)) zhOfNode[k] = zhBuilt[Number(k)];
    }
    nodes.push({ ...n, blocks, md: blocks.join("\n\n") });
  }
  for (const c of index.captions) if (c.titleZh) zh.captions[c.anchor] = c.titleZh;
  for (const t of index.terms) if (t.nameZh) zh.terms[t.term] = { name: t.nameZh, def: t.defZh ?? "" };
  for (const n of index.nrcs) if (n.nameZh) zh.nrcs[n.code] = n.nameZh;

  const strip = <T extends object>(xs: T[], keys: string[]) =>
    xs.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !keys.includes(k))) as T);
  const data: SpecData = {
    meta: index.meta,
    nodes,
    captions: completeCaptions(strip(index.captions, ["titleZh"]), nodes),
    services: index.services,
    nrcs: strip(index.nrcs, ["nameZh"]),
    terms: strip(index.terms, ["nameZh", "defZh"]),
    pages: pages.pages.map((p) => p.lines.join("\n")),
  };
  return new Spec(data, hasZh ? zh : null, index.zh?.memory ?? `viewer/i18n/${index.meta.id}`);
}
