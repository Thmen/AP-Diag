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
