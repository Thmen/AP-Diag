import { useState, type ReactNode } from "react";

/** How one side tab lists its entries: sort direction and whether entries are grouped. */
export interface ListView {
  desc: boolean;
  group: boolean;
}

/** What every list tab gets from the side toolbar. `foldKey` prefixes its group ids in the shared fold state. */
export interface ListProps extends ListView {
  filter: string;
  fold: Fold;
  foldKey: string;
}

/** Opened group ids of the side lists (groups start folded), kept across tab switches. */
export interface Fold {
  opened: Set<string>;
  toggle: (id: string) => void;
  /** Fold every group whose id starts with `prefix`. */
  reset: (prefix: string) => void;
}

export function useFold(): Fold {
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const reset = (prefix: string) => setOpened((prev) => new Set([...prev].filter((id) => !id.startsWith(prefix))));
  return { opened, toggle, reset };
}

/** A collapsible list group; `force` keeps it open (a search shows its hits even in a folded group). */
export function FoldGroup({ id, title, count, fold, force, children }: { id: string; title: ReactNode; count: number; fold: Fold; force: boolean; children: ReactNode }) {
  const open = force || fold.opened.has(id);
  return (
    <section className="group">
      <h4 className="group-toggle" onClick={() => fold.toggle(id)}>
        <span className="caret">{open ? "▾" : "▸"}</span>
        <span className="group-title">{title}</span>
        <span className="group-n">{count}</span>
      </h4>
      {open && children}
    </section>
  );
}

/** Groups of `items` in the order their keys first appear. */
export function groupBy<T>(items: T[], key: (t: T) => string): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const t of items) {
    const k = key(t);
    const list = out.get(k);
    if (list) list.push(t);
    else out.set(k, [t]);
  }
  return [...out];
}
