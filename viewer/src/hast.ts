import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import type { HexMode } from "./types";

type Splitter = (text: string) => ElementContent[] | null;

function walk(node: Root | Element, split: Splitter, skip: Set<string>) {
  const next: (RootContent | ElementContent)[] = [];
  let changed = false;
  for (const child of node.children) {
    if (child.type === "text") {
      const parts = split(child.value);
      if (parts) {
        next.push(...parts);
        changed = true;
        continue;
      }
    } else if (child.type === "element" && !skip.has(child.tagName)) {
      walk(child, split, skip);
    }
    next.push(child);
  }
  if (changed) node.children = next as typeof node.children;
}

const text = (value: string): Text => ({ type: "text", value });

/** Renders `27₁₆` either as ISO notation (27<sub>16</sub>) or as 0x27. */
export function rehypeHex(options: { mode: HexMode }) {
  const re = /([0-9A-F]{2,8})\u2081\u2086/g;
  return (tree: Root) =>
    walk(
      tree,
      (s) => {
        if (!s.includes("\u2081\u2086")) return null;
        const out: ElementContent[] = [];
        let last = 0;
        for (const m of s.matchAll(re)) {
          if (m.index! > last) out.push(text(s.slice(last, m.index)));
          const children: ElementContent[] =
            options.mode === "0x"
              ? [text("0x" + m[1])]
              : [text(m[1]), { type: "element", tagName: "sub", properties: {}, children: [text("16")] }];
          out.push({ type: "element", tagName: "span", properties: { className: ["hex"], title: `0x${m[1]}` }, children });
          last = m.index! + m[0].length;
        }
        if (last < s.length) out.push(text(s.slice(last)));
        return out;
      },
      new Set(),
    );
}

/** Marks the first occurrence (per rendered section) of each glossary entry with <span class="term">. */
export function rehypeTerms(options: { re: RegExp | null }) {
  const { re } = options;
  if (!re) return () => undefined;
  return (tree: Root) => {
    const seen = new Set<string>();
    walk(
      tree,
      (s) => {
        re.lastIndex = 0;
        let out: ElementContent[] | null = null;
        let last = 0;
        for (const m of s.matchAll(re)) {
          if (seen.has(m[0])) continue;
          seen.add(m[0]);
          out ??= [];
          if (m.index! > last) out.push(text(s.slice(last, m.index)));
          out.push({ type: "element", tagName: "span", properties: { className: ["term"], dataTerm: m[0] }, children: [text(m[0])] });
          last = m.index! + m[0].length;
        }
        if (!out) return null;
        if (last < s.length) out.push(text(s.slice(last)));
        return out;
      },
      new Set(["a", "code", "pre", "span"]),
    );
  };
}

export function glossaryRegex(surfaces: Iterable<string>): RegExp | null {
  const list = [...surfaces].sort((a, b) => b.length - a.length);
  if (!list.length) return null;
  const esc = list.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`(?<![A-Za-z0-9_])(?:${esc.join("|")})(?![A-Za-z0-9_])`, "g");
}

const hasClass = (e: Element, c: string) => {
  const cn = e.properties?.className;
  return Array.isArray(cn) ? cn.includes(c) : cn === c;
};
const hasImg = (e: Element): boolean => e.tagName === "img" || e.children.some((c) => c.type === "element" && hasImg(c));
const plain = (e: Element | ElementContent): string =>
  e.type === "text" ? e.value : e.type !== "element" ? "" : e.tagName === "br" ? "\n" : e.children.map(plain).join("");

/** A figure caption with no image nearby (lost or misparsed by MinerU, or far away behind a long key) links to the PDF page. */
export function rehypeFigurePdf(options: { page: number }) {
  return (tree: Root) => {
    const els = tree.children.filter((c): c is Element => c.type === "element" && !hasClass(c, "bk"));
    let page = options.page;
    els.forEach((e, i) => {
      if (hasClass(e, "pg")) {
        page = Number(e.properties?.dataPage) || page;
        return;
      }
      if (!hasClass(e, "caption") || !/^\s*(?:Figure|图)\s/.test(plain(e))) return;
      const near = (j: number) => els[j] && !hasClass(els[j], "pg") && hasImg(els[j]);
      for (let j = i - 1; j >= Math.max(0, i - 12) && !hasClass(els[j], "caption"); j--) if (near(j)) return;
      if (near(i + 1) || near(i + 2)) return;
      e.children.push({
        type: "element",
        tagName: "button",
        properties: { className: ["fig-pdf"], dataPage: page, title: "图注附近没有识别出图片，点击在右侧 PDF 中查看原图" },
        children: [text(`图见 PDF p.${page}`)],
      });
    });
  };
}

const rowCells = (tr: Element): Element[] => tr.children.filter((c): c is Element => c.type === "element" && (c.tagName === "td" || c.tagName === "th"));
const spanOf = (e: Element, attr: "rowSpan" | "colSpan"): number => {
  const v = Number(e.properties?.[attr]);
  return Number.isFinite(v) && v > 1 ? v : 1;
};
/** Rendered column width of a row (sum of colspans). */
const rowWidth = (tr: Element): number => rowCells(tr).reduce((n, c) => n + spanOf(c, "colSpan"), 0);

/** A `Message direction | Message type | A_Data byte | Byte value | Mnemonic` band, not a column header. */
const isBandRow = (cells: string[]): boolean => {
  const first = (cells[0] ?? "").toLowerCase();
  return /^(message direction|message type|service request|service response)$/.test(first) || cells.filter(Boolean).length <= 2 && /message/.test(first);
};

/**
 * Normalises the machine-converted tables of one block so they render like the PDF's table.
 *
 * MinerU restarts a table at a page break (two adjacent `<table>`s for one table, Table 95/109/113…),
 * leaves the PDF's repeated page header inside a merged table, and sometimes loses the tail of a
 * wrapped cell to a trailing one-cell row. The fixes are purely presentational — the English source
 * stored in the dataset is untouched, so no translation key or fingerprint moves:
 *
 *  - adjacent tables whose header band matches are merged into one (the caption above the first wins);
 *  - a repeat of the table's own header band inside it is dropped (the PDF reprints it on each page);
 *  - one-cell rows of prose that continue the cell above are joined back into it;
 *  - the real column header becomes `<thead>`; the `Message direction`/`Message type` band above it
 *    stays in `<tbody>` so the sticky header shows what the columns mean;
 *  - a table spanning PDF pages gets `data-page` on the rows where a page starts, plus the PDF's own
 *    `Table N (continued)` note row at that place.
 */
export function rehypeTables(options: { pages?: (k: number, rows: string[]) => number[] | null; note?: (k: number, page: number) => string | null } = {}) {
  return (tree: Root) => {
    const tables: { table: Element; k: number }[] = [];
    // The reader puts `<div class="bk" data-k="i">` before each block, so the block index a table
    // belongs to is read from the tree itself rather than guessed from a table count.
    let k = -1;
    const collect = (e: Root | Element) => {
      for (const c of e.children) {
        if (c.type !== "element") continue;
        if (hasClass(c, "bk")) {
          k = Number(c.properties?.dataK);
          continue;
        }
        if (c.tagName === "table") {
          if (!hasClass(c, "abbr-table")) tables.push({ table: c, k });
        } else collect(c);
      }
    };
    collect(tree);
    const seenBlock = new Set<number>();

    for (const { table } of tables) {
      const body = table.children.find((c): c is Element => c.type === "element" && c.tagName === "tbody");
      const host = body ?? table;
      let trs = host.children.filter((c): c is Element => c.type === "element" && c.tagName === "tr");
      const head = trs.length ? rowWidth(trs[0]) : 0;
      if (head < 2) continue;
      const headText = trs.length ? rowCells(trs[0]).map((c) => plain(c).trim().toLowerCase()) : [];

      // The PDF reprints the column header on every page; MinerU keeps it in the middle of the table.
      const seenHead = new Set<string>();
      trs = trs.filter((tr, i) => {
        const cells = rowCells(tr).map((c) => plain(c).trim().toLowerCase());
        if (!cells.length) return false;
        const key = cells.join("\u0001");
        if (i > 0 && cells.length === headText.length && key === headText.join("\u0001")) return false; // repeated header
        if (i > 0 && cells[0] === "message direction" && seenHead.has(cells[0])) return false;         // repeated band
        seenHead.add(cells[0]);
        return true;
      });

      // A row carrying nothing but prose is the tail of the cell above it (A.1's 26₁₆ description).
      for (let i = 1; i < trs.length; i++) {
        const cs = rowCells(trs[i]);
        if (cs.length !== 1 || rowWidth(trs[i]) !== 1) continue;
        const txt = plain(cs[0]).trim();
        if (txt.length < 20) continue;
        const prev = rowCells(trs[i - 1]);
        if (!prev.length) continue;
        // A previous row that already spans downward is real HTML: this one cell is the next line
        // of the column that did not span (the description), not a tail to glue onto the mnemonic.
        if (prev.some((c) => spanOf(c, "rowSpan") > 1)) continue;
        const target = prev[prev.length - 1];
        const before = plain(target);
        if (!/\s$/.test(before) && !/[.,;:]$/.test(before)) target.children.push(text(" "));
        target.children.push(...cs[0].children);
        // Widen the cell to the table's own width, or the row stays short and the grid shifts.
        target.properties.colSpan = Math.max(1, head - (rowWidth(trs[i - 1]) - spanOf(target, "colSpan")));
        trs.splice(i, 1);
        i--;
      }
      host.children = trs as typeof host.children;
    }

    // ── 2. a table MinerU restarted mid-way: merge it into the one above ───────────────────
    const mergeable = (a: Element, b: Element): boolean => {
      const ta = a.children.find((c): c is Element => c.type === "element" && c.tagName === "tbody") ?? a;
      const tb = b.children.find((c): c is Element => c.type === "element" && c.tagName === "tbody") ?? b;
      const ra = ta.children.find((c): c is Element => c.type === "element" && c.tagName === "tr");
      const rb = tb.children.find((c): c is Element => c.type === "element" && c.tagName === "tr");
      if (!ra || !rb) return false;
      const ca = rowCells(ra).map((c) => plain(c).trim().toLowerCase());
      const cb = rowCells(rb).map((c) => plain(c).trim().toLowerCase());
      // Both halves start with the PDF's `Message direction` band and agree on its value.
      return ca.length >= 2 && cb.length >= 2 && ca[0] === cb[0] && ca[0].startsWith("message direction") && ca[1] === cb[1];
    };
    const normalize = (e: Root | Element) => {
      for (let i = 0; i < e.children.length; i++) {
        const c = e.children[i];
        if (c.type !== "element") continue;
        normalize(c);
        if (c.tagName !== "div" || !hasClass(c, "table-wrap")) continue;
        const t = c.children.find((x): x is Element => x.type === "element" && x.tagName === "table");
        // Find the next table wrapper, skipping the hidden block keys the reader inserts.
        let j = i + 1;
        while (j < e.children.length && e.children[j].type === "element"
          && (hasClass(e.children[j] as Element, "bk") || hasClass(e.children[j] as Element, "pg"))) j++;
        const next = e.children[j];
        if (!t || !next || next.type !== "element" || next.tagName !== "div" || !hasClass(next, "table-wrap")) continue;
        const t2 = next.children.find((x): x is Element => x.type === "element" && x.tagName === "table");
        if (!t2 || !mergeable(t, t2)) continue;
        const from = t2.children.find((x): x is Element => x.type === "element" && x.tagName === "tbody") ?? t2;
        const into = t.children.find((x): x is Element => x.type === "element" && x.tagName === "tbody") ?? t;
        const trs = from.children.filter((x): x is Element => x.type === "element" && x.tagName === "tr");
        // The second half repeats the band and the column header; keep only its data rows.
        const isHeader = (tr: Element) => {
          const cells = rowCells(tr).map((x) => plain(x).trim().toLowerCase());
          return cells[0].startsWith("message direction") || cells[0].startsWith("message type") || cells[0] === "a_data byte";
        };
        let skipped = 0;
        for (const tr of trs) (isHeader(tr) && skipped < 3 ? skipped++ : into.children.push(tr));
        e.children.splice(j, 1);
      }
    };
    normalize(tree);

    // ── 3. the real column header goes into <thead>, so it can stick ──────────────────────
    for (const { table } of tables) {
      const body = table.children.find((c): c is Element => c.type === "element" && c.tagName === "tbody");
      const host = body ?? table;
      const trs = host.children.filter((c): c is Element => c.type === "element" && c.tagName === "tr");
      // The band (`Message direction`, `Message type`) is not a column header: skip it and take the row
      // that names the columns, so the sticky header means something while the table scrolls.
      const at = trs.findIndex((tr, i) => {
        const cells = rowCells(tr).map((c) => plain(c).trim());
        return cells.length >= 3 && !isBandRow(cells) && i <= 2;
      });
      if (at < 0) continue;
      const header = trs[at];
      header.children = rowCells(header).map((c) => ({ ...c, tagName: "th" }));
      const thead: Element = { type: "element", tagName: "thead", properties: {}, children: [header] };
      host.children = host.children.filter((c) => c !== header);
      table.children = [thead, ...table.children.filter((c) => c !== thead)];
    }

    // ── 4. page boundaries inside a table that runs over several PDF pages ────────────────
    for (const { table, k } of tables) {
      if (seenBlock.has(k)) continue;
      const body = table.children.find((c): c is Element => c.type === "element" && c.tagName === "tbody");
      const host = body ?? table;
      const trs = host.children.filter((c): c is Element => c.type === "element" && c.tagName === "tr");
      // A block holds one logical table even when the converter split it in two; the runs belong to
      // the first table of the block that matches them.
      const pages = options.pages?.(k, trs.map((tr) => plain(tr)));
      if (!pages) continue;
      seenBlock.add(k);
      const cols = Math.max(...trs.map(rowWidth));
      const out: ElementContent[] = [];
      trs.forEach((tr, i) => {
        const p = pages[i];
        if (p && p !== pages[i - 1]) {
          tr.properties ??= {};
          tr.properties.dataPage = String(p);
          // The PDF prints `Table N (continued)` where the table picks up on the next page.
          const label = options.note?.(k, p);
          if (label && out.length) {
            out.push({
              type: "element",
              tagName: "tr",
              properties: { className: ["cont-note"] },
              children: [{ type: "element", tagName: "td", properties: { colSpan: cols }, children: [text(label)] }],
            });
          }
        }
        out.push(tr);
      });
      host.children = out as typeof host.children;
      table.properties ??= {};
      table.properties.dataPaged = "1";
    }
  };
}

/** Lets cells holding long unbroken identifiers wrap anywhere, so narrow columns of short words keep their words intact. */
export function rehypeLongCells() {
  const visit = (e: Root | Element) => {
    for (const c of e.children) {
      if (c.type !== "element") continue;
      if ((c.tagName === "td" || c.tagName === "th") && !hasClass(c, "code-cell")) {
        if (plain(c).split(/\s+/).some((w) => w.length >= 24)) {
          const cn = c.properties.className;
          c.properties.className = [...(Array.isArray(cn) ? cn : cn ? [String(cn)] : []), "long-token"];
        }
      } else visit(c);
    }
  };
  return (tree: Root) => visit(tree);
}

/** Wraps search terms in <mark>. */
export function rehypeHighlight(options: { terms: string[] }) {
  const terms = options.terms.filter((t) => t.length >= 2);
  if (!terms.length) return () => undefined;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return (tree: Root) =>
    walk(
      tree,
      (s) => {
        re.lastIndex = 0;
        if (!re.test(s)) return null;
        re.lastIndex = 0;
        const out: ElementContent[] = [];
        let last = 0;
        for (const m of s.matchAll(re)) {
          if (m.index! > last) out.push(text(s.slice(last, m.index)));
          out.push({ type: "element", tagName: "mark", properties: {}, children: [text(m[0])] });
          last = m.index! + m[0].length;
        }
        if (last < s.length) out.push(text(s.slice(last)));
        return out;
      },
      new Set(["mark"]),
    );
}
