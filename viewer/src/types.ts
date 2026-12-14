export interface SpecNode {
  id: string;
  num: string;
  title: string;
  page: number;
  kind: "front" | "clause" | "annex" | "back";
  parent: string | null;
  level: number;
  children: string[];
  /** Body blocks in source order (index = block k); page markers are `<div class="pg" data-page="N"></div>`. */
  blocks: string[];
  md: string;
    /**
     * Blocks whose table runs over a PDF page break: block index → `[rowIndex, rowKey, page]` runs, the
     * page a row starts on (only where it differs from the row above). The index keeps the mapping
     * valid in any language; the key disambiguates when the reader merged rows.
     */
    tablePages?: Record<string, [number, string, number][]>;
  /** The PDF's own `Table N (continued)` marks: block index → [[page, label], …]. */
  contNotes?: Record<string, [number, string][]>;
}

export interface Caption {
  id: string; // "table:23" | "figure:7"
  kind: "table" | "figure";
  num: string;
  title: string;
  page: number;
  node: string | null;
  anchor: string;
  inMarkdown: boolean;
}

export interface SessionCell {
  state: "yes" | "no" | "cond";
  note?: string;
}

export interface SubFunction {
  code: string;
  end: string | null;
  name: string;
  cvt: string;
  mnemonic: string;
  /** Code list when one row covers several values, e.g. "03₁₆, 05₁₆, 07₁₆ to 41₁₆". */
  codes: string | null;
}

export interface MessageDef {
  caption: string;
  table: string; // caption id, e.g. "table:24"
  node: string;
  rows: string[][]; // [byte, parameter, cvt, value, mnemonic]
  notes: string[];
}

export interface Service {
  sid: string;
  rsid: string;
  name: string;
  node: string;
  page: number;
  unit: string | null;
  unitTitle: string | null;
  nrcs: string[];
  sessions: { default: SessionCell; nonDefault: SessionCell } | null;
  subfunctions: SubFunction[];
  subfunctionNode: string | null;
  requests: MessageDef[];
  responses: MessageDef[];
}

export interface Term {
  term: string;
  alias: string[];
  def: string;
  ref: string;
  kind: "term" | "abbr";
}

export interface Nrc {
  code: string;
  end: string | null;
  name: string;
  mnemonic: string;
  desc: string;
  services: string[];
}

export interface SpecData {
  meta: {
    id: string;
    title: string;
    short: string;
    /** Short label under the document name, e.g. "DoIP · 传输协议与网络层". */
    subtitle?: string;
    pdf: string;
    markdown: string;
    pageCount: number;
    generated: string;
    stats: Record<string, number>;
  };
  nodes: SpecNode[];
  captions: Caption[];
  services: Service[];
  nrcs: Nrc[];
  terms: Term[];
  pages: string[];
}

/** Text anchor used to locate the same passage on the other side (Markdown ↔ PDF). */
export interface TextAnchor {
  page: number;
  text: string;
  seq: number;
}

export type HexMode = "iso" | "0x";

/** en = original, zh = Chinese (untranslated blocks fall back to English), bi = paragraph-by-paragraph bilingual. */
export type Lang = "en" | "zh" | "bi";

export interface ZhData {
  titles: Record<string, string>;
  captions: Record<string, string>; // caption anchor → Chinese title
  terms: Record<string, { name: string; def: string }>;
  nrcs: Record<string, string>;
  blocks: Record<string, Record<string, string>>; // node → block index → Chinese Markdown
  /** node → block index → [source hash, translation-memory file under viewer/i18n/<spec>/blocks/, reviewed tag, state t|s|u|x] */
  blockInfo: Record<string, Record<string, [string, string | null, string, BlockMeta["state"]]>>;
  stats: Record<string, number>;
}

/** Text stored in the dataset files: a string, or a list of lines when it contains line breaks. */
export type StoredText = string | string[];

/** One entry of a node's "blocks" in viewer/public/data/<stem>/clauses/*.json. */
export type StoredBlock =
  | { page: number }
  | {
      key: string;
      en: StoredText;
      zh?: StoredText;
      state?: "t" | "s" | "u" | "x";
      hash?: string;
      file?: string;
      reviewed?: string;
      captionsZh?: Record<string, string>;
    };

export interface StoredNode extends Omit<SpecNode, "blocks" | "md"> {
  titleZh?: string;
  blocks: StoredBlock[];
}

/** viewer/public/data/<stem>/index.json */
export interface StoredIndex {
  format: number;
  meta: SpecData["meta"];
  zh?: { memory: string; stats: Record<string, number> };
  chapters: { root: string; file: string; nodes: number }[];
  captions: (Caption & { titleZh?: string })[];
  services: Service[];
  nrcs: (Nrc & { nameZh?: string })[];
  terms: (Term & { nameZh?: string; defZh?: string })[];
}

export interface BlockMeta {
  key: string;
  hash: string | null;
  file: string | null;
  reviewed: string;
  state: "t" | "s" | "u" | "x" | "?";
}

/** One entry of viewer/public/data/catalog.json. */
export interface CatalogEntry {
  id: string;
  short: string;
  subtitle: string;
  title: string;
}

export type Route =
  | { view: "node"; id: string; anchor?: string; q?: string }
  /** A 速查 page (components/Summaries.tsx), e.g. `matrix`. */
  | { view: "summary"; id: string };
