import { useState, type ReactNode } from "react";

/**
 * The one ⓘ hint used across the reader: a small icon that shows `text` in a dark popover on hover, or on click
 * until it loses focus. Any "explain this field" text should go here instead of a permanent paragraph.
 */
export function InfoTip({ text, align = "center", wide = false }: { text: ReactNode; align?: "center" | "start" | "end"; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <span className={`info-tip ${align}${wide ? " wide" : ""}${open ? " open" : ""}`}>
      <button type="button" aria-label="说明" aria-expanded={open} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="8" cy="4.9" r="0.85" fill="currentColor" />
        </svg>
      </button>
      <span className="info-pop" role="tooltip">
        {text}
      </span>
    </span>
  );
}
