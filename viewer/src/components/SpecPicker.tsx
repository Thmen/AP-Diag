import { useEffect, useRef, useState } from "react";
import type { CatalogEntry } from "../types";

interface Props {
  catalog: CatalogEntry[];
  /** The spec being shown or, while switching, the one being loaded. */
  value: string;
  fallback: { short: string; subtitle?: string; title: string };
  onPick: (id: string) => void;
}

export function SpecPicker({ catalog, value, fallback, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const cur = catalog.find((c) => c.id === value) ?? fallback;

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    addEventListener("mousedown", down);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("mousedown", down);
      removeEventListener("keydown", key);
    };
  }, [open]);

  const many = catalog.length > 1;
  return (
    <div className="spec-pick" ref={box}>
      <button
        className="spec-trigger"
        title={cur.title}
        aria-label="选择规范"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={!many}
        onClick={() => setOpen(!open)}
      >
        <b>{cur.short}</b>
        {cur.subtitle && <span className="spec-sub">{cur.subtitle}</span>}
        {many && (
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      {open && (
        <ul className="spec-menu" role="listbox" aria-label="规范">
          {catalog.map((c) => (
            <li key={c.id} role="option" aria-selected={c.id === value}>
              <button
                className={c.id === value ? "on" : ""}
                autoFocus={c.id === value}
                onClick={() => {
                  setOpen(false);
                  if (c.id !== value) onPick(c.id);
                }}
              >
                <span className="spec-row">
                  <b>{c.short}</b>
                  <span className="spec-sub">{c.subtitle}</span>
                </span>
                <span className="spec-title">{c.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
