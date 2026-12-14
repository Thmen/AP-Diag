import MiniSearch from "minisearch";
import { SUB16, type Spec } from "./data";
import type { HexMode } from "./types";
import { fmtHex } from "./data";

export interface Jump {
  kind: "service" | "nrc" | "clause" | "table" | "figure" | "page";
  label: string;
  detail?: string;
  target: { id: string; anchor?: string } | { page: number };
}

export interface Hit {
  id: string;
  label: string;
  snippet: string;
  page: number;
  score: number;
}

/** `0x27`, `27h`, `$27`, `27₁₆` → `0x27`; everything else lower-cased. */
export function normalizeToken(t: string): string {
  const m = /^(?:0x|\$)?([0-9a-f]{2,8})(?:h|\u2081\u2086)?$/i.exec(t);
  if (m && (/^(0x|\$)/i.test(t) || /(h|\u2081\u2086)$/i.test(t))) return "0x" + m[1].toLowerCase();
  return t.toLowerCase();
}

const CJK_RUN = /[\u3400-\u9fff]+/g;

/** Chinese has no word boundaries: index overlapping character bigrams. */
const cjkBigrams = (run: string) => (run.length < 2 ? [run] : Array.from({ length: run.length - 1 }, (_, i) => run.slice(i, i + 2)));

const tokenize = (s: string) =>
  s
    .replace(/([0-9A-F]{2,8})\u2081\u2086/g, " 0x$1 ")
    .replace(CJK_RUN, (run) => ` ${cjkBigrams(run).join(" ")} `)
    .split(/[\s,;:()[\]{}<>"'“”‘’=/\\|，。；：、（）《》—]+/)
    .map((t) => t.replace(/^[.\-–—]+|[.\-–—]+$/g, ""))
    .filter(Boolean);

const isCjk = (t: string) => /[\u3400-\u9fff]/.test(t);

const nextIdle = () =>
  new Promise<void>((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => r(), { timeout: 500 }) : setTimeout(r, 0)));
const yieldToPage = () => new Promise<void>((r) => setTimeout(r, 0));

const searches = new WeakMap<Spec, SpecSearch>();

export class SpecSearch {
  /** Indexing all of ISO 14229-1 takes ~0.7 s, so it runs in idle slices and is finished on demand by the first query. */
  private ms: MiniSearch | null = null;

  static of(spec: Spec): SpecSearch {
    let s = searches.get(spec);
    if (!s) searches.set(spec, (s = new SpecSearch(spec)));
    return s;
  }

  private constructor(private spec: Spec) {
    void this.warm();
  }

  private create(): MiniSearch {
    return new MiniSearch({
      fields: ["label", "text", "labelZh", "textZh"],
      storeFields: [],
      tokenize,
      processTerm: (t) => normalizeToken(t),
      searchOptions: {
        boost: { label: 3, labelZh: 3 },
        prefix: (t) => t.length >= 3 && !isCjk(t),
        fuzzy: (t) => (t.length >= 6 && !isCjk(t) ? 0.15 : false),
        combineWith: "AND",
      },
    });
  }

  private doc(n: Spec["data"]["nodes"][number]) {
    return {
      id: n.id,
      label: `${n.num} ${n.title}`,
      text: this.spec.text(n.id),
      labelZh: this.spec.zh?.titles[n.id] ?? "",
      textZh: this.spec.textZh(n.id),
    };
  }

  private async warm() {
    await nextIdle();
    const ms = this.create();
    const nodes = this.spec.data.nodes;
    let i = 0;
    while (i < nodes.length && !this.ms) {
      const until = performance.now() + 12;
      do ms.add(this.doc(nodes[i++]));
      while (i < nodes.length && performance.now() < until);
      await yieldToPage();
    }
    this.ms ??= ms;
  }

  private index(): MiniSearch {
    if (!this.ms) {
      const ms = this.create();
      ms.addAll(this.spec.data.nodes.map((n) => this.doc(n)));
      this.ms = ms;
    }
    return this.ms;
  }

  /** Terms to highlight in the reader (hex queries map back to `27₁₆` form; Chinese words are kept whole). */
  highlightTerms(q: string): string[] {
    return q
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((w) => (isCjk(w) ? [w] : tokenize(w)))
      .map((t) => {
        const n = normalizeToken(t);
        return n.startsWith("0x") ? n.slice(2).toUpperCase() + SUB16 : t;
      });
  }

  jumps(raw: string, mode: HexMode): Jump[] {
    const q = raw.trim();
    if (!q) return [];
    const out: Jump[] = [];
    const spec = this.spec;
    const lower = q.toLowerCase();

    const hex = /^(?:(sid|nrc)\s*)?(?:0x|\$)?([0-9a-f]{2})(?:h)?$/i.exec(q);
    if (hex) {
      const code = hex[2].toUpperCase();
      const want = hex[1]?.toLowerCase();
      const svc = spec.serviceBySid.get(code);
      if (svc && want !== "nrc")
        out.push({ kind: "service", label: `${svc.name}`, detail: `SID 0x${code} · ${svc.node}`, target: { id: svc.node } });
      const nrc = spec.nrcByCode.get(code) ?? spec.data.nrcs.find((n) => n.end && n.code <= code && code <= n.end);
      if (nrc && want !== "sid")
        out.push({
          kind: "nrc",
          label: `${nrc.name}${nrc.mnemonic ? ` (${nrc.mnemonic})` : ""}`,
          detail: `NRC 0x${code} · Table A.1`,
          target: { id: "A.1", anchor: "tbl-A-1" },
        });
    }

    const clause = /^(?:§|clause\s*|章节?\s*)?((?:\d{1,2}|[A-J])(?:\.\d{1,2}){0,5})$/i.exec(q);
    if (clause) {
      const id = clause[1].toUpperCase();
      const n = spec.node(id) ?? spec.node(clause[1]);
      if (n) out.push({ kind: "clause", label: spec.label(n, mode), detail: `p.${n.page}`, target: { id: n.id } });
    }

    const cap = /^(table|tab|t|表|figure|fig|f|图)\s*((?:[A-J]\.)?\d+)$/i.exec(q);
    if (cap) {
      const kind = /^(table|tab|t|表)$/i.test(cap[1]) ? "table" : "figure";
      const c = spec.captionById.get(`${kind}:${cap[2].toUpperCase()}`);
      if (c?.node)
        out.push({
          kind,
          label: `${kind === "table" ? "Table" : "Figure"} ${c.num} — ${fmtHex(c.title, mode)}`,
          detail: `p.${c.page}`,
          target: { id: c.node, anchor: c.anchor },
        });
    }

    const page = /^(?:p|page|第)\s*(\d{1,3})\s*页?$/i.exec(q);
    if (page) {
      const p = Number(page[1]);
      if (p >= 1 && p <= spec.data.meta.pageCount) out.push({ kind: "page", label: `PDF 第 ${p} 页`, target: { page: p } });
    }

    if (lower.length >= 3) {
      for (const s of spec.data.services)
        if (s.name.toLowerCase().includes(lower))
          out.push({ kind: "service", label: s.name, detail: `SID 0x${s.sid} · ${s.node}`, target: { id: s.node } });
      for (const n of spec.data.nrcs)
        if (!n.end && (n.name.toLowerCase().includes(lower) || n.mnemonic.toLowerCase() === lower))
          out.push({
            kind: "nrc",
            label: `${n.name} (${n.mnemonic})`,
            detail: `NRC 0x${n.code} · Table A.1`,
            target: { id: "A.1", anchor: "tbl-A-1" },
          });
    }
    return out.slice(0, 8);
  }

  search(q: string, mode: HexMode, limit = 40): Hit[] {
    if (q.trim().length < 2) return [];
    const terms = this.highlightTerms(q).map((t) => t.toLowerCase());
    return this.index()
      .search(q)
      .slice(0, limit)
      .map((r) => {
        const n = this.spec.node(r.id)!;
        const zh = this.spec.translated ? this.spec.textZh(r.id) : "";
        const useZh = zh && (terms.some((t) => zh.toLowerCase().includes(t)) || !terms.some((t) => this.spec.text(r.id).toLowerCase().includes(t)));
        const text = useZh ? zh : this.spec.text(r.id);
        return { id: r.id, label: this.spec.label(n, mode), snippet: fmtHex(snippet(text, terms), mode), page: n.page, score: r.score };
      });
  }
}

function snippet(text: string, terms: string[], width = 160): string {
  const low = text.toLowerCase();
  let at = -1;
  for (const t of terms) {
    const i = low.indexOf(t);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  if (at < 0) return text.slice(0, width) + (text.length > width ? "…" : "");
  const s = Math.max(0, at - 50);
  return (s > 0 ? "…" : "") + text.slice(s, s + width) + (s + width < text.length ? "…" : "");
}
