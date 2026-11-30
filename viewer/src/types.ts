export interface SpecNode {
  id: string;
  num: string;
  title: string;
  page: number;
  kind: "front" | "clause" | "annex" | "back";
  parent: string | null;
  level: number;
  children: string[];
  md: string;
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
  source: string;
  titles: Record<string, string>;
  captions: Record<string, string>; // caption anchor → Chinese title
  terms: Record<string, { name: string; def: string }>;
  nrcs: Record<string, string>;
  blocks: Record<string, Record<string, string>>; // node → block index → Chinese Markdown
  files?: string[]; // translation-memory files under viewer/i18n/zh/blocks/
  /** node → block index → [source hash, files index (-1 = none), reviewed tag, state t|s|u|x] */
  blockInfo?: Record<string, Record<string, [string, number, string, string]>>;
  stats: Record<string, number>;
}

export interface BlockMeta {
  key: string;
  hash: string | null;
  file: string | null;
  reviewed: string;
  state: "t" | "s" | "u" | "x" | "?";
}

export type Route =
  | { view: "node"; id: string; anchor?: string; q?: string }
  | { view: "matrix" };
