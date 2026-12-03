/**
 * Pseudocode that MinerU flattened into paragraphs (hard line breaks, escaped `_`/`*`, no indentation)
 * or into table cells (line breaks lost). Rebuilt here as code blocks with the nesting of the PDF.
 */

const INDENT = "    ";
const COMMENT_COL_MAX = 60;

/** Numbered pseudocode of Annex D: a "# | Pseudocode Operation" header, then "1 IF (...)", "2 Set ...". */
const PSEUDO_HEAD = /^(?:#\s*)?(?:\*\*)?(Pseudocode Operation|伪代码操作)(?:\*\*)?\s*$/;
const PSEUDO_IN_TABLE = /Pseudocode Operation|伪代码操作/;
const CODE_LINE = /^\s*(?:IF|ELSE|ENDIF|SWITCH|CASE|BREAK|DEFAULT|WHILE|ENDWHILE|EXITWHILE)\b|^\s*[{}]|\/\\?\*|\/\/|;\s*$|==|&&|\|\|/;
/** Lines that end a numbered pseudocode listing (the sentence or figure that follows it). */
const PROSE_AFTER = /^(?:Figure|Table|Key|NOTE|©|图|表|<a |<p |!\[|D\.\d)/;

export const unescapeMd = (s: string): string =>
  s
    .replace(/\\([\\`*_{}[\]()#+\-.!|<>~])/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const escapeHtml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const fence = (lines: string[]): string => ["```text", ...lines, "```"].join("\n");

/** Indentation carried across the code blocks of one clause (a listing can be split by a page break). */
export interface CodeState {
  level: number;
  /** Indent level of the CASE labels of each open SWITCH. */
  cases: number[];
  switchAt: number | null;
  /** Unclosed parentheses: the statement continues on the next line. */
  open: number;
  inComment: boolean;
}

export const newCodeState = (): CodeState => ({ level: 0, cases: [], switchAt: null, open: 0, inComment: false });

/** Code text of a line without comments and string literals, updating the block-comment state. */
function codePart(t: string, st: CodeState): string {
  let s = t;
  if (st.inComment) {
    const end = s.indexOf("*/");
    if (end < 0) return "";
    st.inComment = false;
    s = s.slice(end + 2);
  }
  s = s.replace(/\/\*[\s\S]*?\*\//g, " ");
  const open = s.indexOf("/*");
  if (open >= 0) {
    st.inComment = true;
    s = s.slice(0, open);
  }
  return s.replace(/\/\/.*$/, "").replace(/“[^”]*”|"[^"]*"/g, "");
}

const parenDelta = (s: string): number => (s.match(/\(/g)?.length ?? 0) - (s.match(/\)/g)?.length ?? 0);

/** SWITCH/CASE, IF/ELSE/ENDIF and WHILE/ENDWHILE nesting; continuation lines get a hanging indent. */
function indentStructured(lines: string[], st: CodeState): string[] {
  const out: string[] = [];
  const commentTail: boolean[] = [];
  for (const raw of lines) {
    const t = unescapeMd(raw).trim();
    if (!t) continue;
    commentTail.push(st.inComment);
    let lvl: number;
    if (st.open > 0 || st.inComment) lvl = st.level + 1;
    else if (/^END(?:IF|WHILE|FOR|SWITCH)\b/.test(t)) lvl = st.level = Math.max(0, st.level - 1);
    else if (/^ELSE\b/.test(t)) lvl = Math.max(0, st.level - 1);
    else if (/^(?:IF|WHILE|FOR)\b/.test(t)) lvl = st.level++;
    else if (/^SWITCH\b/.test(t)) lvl = st.switchAt = st.level;
    else if (t.startsWith("{")) {
      lvl = (st.switchAt ?? st.level - 1) + 1;
      st.switchAt = null;
      st.cases.push(lvl);
      st.level = lvl + 1;
    } else if (t.startsWith("}")) {
      const c = st.cases.pop();
      lvl = c ?? Math.max(0, st.level - 1);
      st.level = Math.max(0, lvl - (c === undefined ? 0 : 1));
    } else if (/^(?:CASE|DEFAULT)\b/.test(t)) {
      lvl = st.cases.at(-1) ?? Math.max(0, st.level - 1);
      st.level = lvl + 1;
    } else lvl = st.level;
    st.open = Math.max(0, st.open + parenDelta(codePart(t, st)));
    out.push(INDENT.repeat(lvl) + t);
  }
  return alignComments(out, commentTail);
}

/** Lines up trailing comments in one column, as the PDF does; the rest of a multi-line comment follows its opening. */
function alignComments(lines: string[], commentTail: boolean[]): string[] {
  const split = lines.map((l) => {
    const body = l.trimStart();
    const at = Math.min(...["/*", "//"].map((m) => body.indexOf(m)).filter((i) => i > 0), Infinity);
    if (!Number.isFinite(at)) return null;
    const cut = l.length - body.length + at;
    return { code: l.slice(0, cut).trimEnd(), comment: l.slice(cut) };
  });
  const widths = split.filter((s) => s && s.code.length <= COMMENT_COL_MAX).map((s) => s!.code.length);
  if (!widths.length) return lines;
  const col = Math.max(...widths) + 2;
  let commentAt = 0;
  return lines.map((l, i) => {
    if (commentTail[i]) return " ".repeat(commentAt + 3) + l.trimStart();
    const s = split[i];
    if (!s) return l;
    const out = s.code.length < col ? s.code.padEnd(col) + s.comment : `${s.code}  ${s.comment}`;
    commentAt = out.length - s.comment.length;
    return out;
  });
}

/**
 * Annex D listings have no ENDIF: an IF right after another IF/ELSE header is nested in it, any other IF
 * starts again at the top level; ELSE lines up with the innermost open IF; statements sit one level under
 * their header and unnumbered continuation lines two levels under their statement.
 */
function indentNumbered(lines: string[], head: string): string[] {
  const stmts: { n: string; t: string; more: string[] }[] = [];
  for (const raw of lines) {
    const t = unescapeMd(raw).trim();
    if (!t) continue;
    const m = /^(\d{1,2})\s+(\S.*)$/.exec(t);
    if (m) stmts.push({ n: m[1], t: m[2], more: [] });
    else stmts.at(-1)?.more.push(t);
  }
  const out = [`${"#".padStart(2)}  ${head}`];
  let ifs: number[] = [];
  let header = 0;
  let afterHeader = false;
  for (const s of stmts) {
    let lvl: number;
    if (/^ELSE\b/.test(s.t)) {
      lvl = header = ifs.at(-1) ?? 0;
      afterHeader = true;
    } else if (/^IF\b/.test(s.t)) {
      if (afterHeader) ifs.push((lvl = header + 1));
      else ifs = [(lvl = 0)];
      header = lvl;
      afterHeader = true;
    } else {
      lvl = header + 1;
      afterHeader = false;
    }
    out.push(`${s.n.padStart(2)}  ${INDENT.repeat(lvl)}${s.t}`);
    for (const c of s.more) out.push(`    ${INDENT.repeat(lvl + 2)}${c}`);
  }
  return out;
}

function isStructuredCode(b: string): boolean {
  if (/^```/.test(b)) return true;
  if (/^\s*[<|!]/.test(b)) return false;
  const lines = b.split("\n").filter((l) => l.trim());
  return lines.length >= 3 && lines.filter((l) => CODE_LINE.test(l)).length / lines.length >= 0.3;
}

/** Numbered listing written as a paragraph: the header line, the listing, then the sentence after it. */
function numberedParagraph(b: string): string | null {
  const lines = b.split("\n");
  const h = lines.findIndex((l) => PSEUDO_HEAD.test(unescapeMd(l).trim()));
  if (h < 0) return null;
  let end = h + 1;
  while (end < lines.length && !PROSE_AFTER.test(lines[end].trim())) end++;
  const head = PSEUDO_HEAD.exec(unescapeMd(lines[h]).trim())![1];
  const rest = lines.slice(end).join("\n");
  return [lines.slice(0, h).join("\n"), fence(indentNumbered(lines.slice(h + 1, end), head)), rest].filter((s) => s.trim()).join("\n\n");
}

/** Numbered listing from the PDF text layer, found by the status-bit flag its first line initialises. */
function listingFromPages(flag: string, page: number, pageLines: (p: number) => string[] | undefined): string[] | null {
  const first = new RegExp(`^\\s*1\\s+IF\\s*\\(\\s*initializationFlag_${flag}\\b`);
  for (let p = page; p <= page + 3; p++) {
    const lines = [...(pageLines(p) ?? []), ...(pageLines(p + 1) ?? [])];
    const at = lines.findIndex((l) => first.test(l));
    if (at < 0) continue;
    let end = at + 1;
    const stop = (l: string) => !l || PROSE_AFTER.test(l) || /^\d+$/.test(l);
    while (end < lines.length && !stop(lines[end].trim()) && end - at < 60) end++;
    return lines.slice(at, end);
  }
  return null;
}

/** Table whose last rows hold a numbered listing: replace those rows with one cell holding the code block. */
function numberedInTable(b: string, page: number, pageLines: (p: number) => string[] | undefined): string | null {
  const m = PSEUDO_IN_TABLE.exec(b);
  if (!m || !b.includes("<table")) return null;
  const from = b.lastIndexOf("<tr", m.index);
  const to = b.indexOf("</table>", m.index);
  const flag = /initializationFlag(?:\\?_|\s+)([A-Z]+)/.exec(b.slice(m.index))?.[1];
  if (from < 0 || to < 0 || !flag) return null;
  const listing = listingFromPages(flag, page, pageLines);
  if (!listing) return null;
  const firstRow = /<tr>([\s\S]*?)<\/tr>/.exec(b)?.[1] ?? "";
  const cols = [...firstRow.matchAll(/<td([^>]*)>/g)].reduce((n, t) => n + Number(/colspan="?(\d+)/.exec(t[1])?.[1] ?? 1), 0) || 1;
  const code = escapeHtml(indentNumbered(listing, m[0]).join("\n"));
  return `${b.slice(0, from)}<tr><td colspan="${cols}" class="code-cell"><pre class="code"><code>${code}</code></pre></td></tr>${b.slice(to)}`;
}

/**
 * Rewrites the pseudocode blocks of one clause. `blocks` are the clause's Markdown blocks in order
 * (page markers included); `page` is the clause start page.
 */
export function rebuildCode(blocks: string[], page: number, pageLines: (p: number) => string[] | undefined): string[] {
  let st: CodeState | null = null;
  return blocks.map((b) => {
    const pg = /^<div class="pg" data-page="(\d+)"/.exec(b);
    if (pg) {
      page = Number(pg[1]);
      return b;
    }
    if (!b.trim()) return b;
    const numbered = numberedInTable(b, page, pageLines) ?? numberedParagraph(b);
    if (numbered !== null) {
      st = null;
      return numbered;
    }
    if (!isStructuredCode(b)) {
      st = null;
      return b;
    }
    st ??= newCodeState();
    const lines = b.split("\n").filter((l) => !/^```/.test(l));
    return fence(indentStructured(lines, st));
  });
}
