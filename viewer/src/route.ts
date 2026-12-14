import { useEffect, useState } from "react";
import type { Route } from "./types";

/** `#/s/<dataset>/n/…` carries the document; a bare `#/n/…` is the original ISO 14229-1 links. */
const SPEC_RE = /^#\/s\/([^/]+)(.*)$/;

export function specFromHash(hash: string, fallback: string): string {
  const m = SPEC_RE.exec(hash);
  return m ? decodeURIComponent(m[1]) : fallback;
}

function routeBody(hash: string): string {
  const m = SPEC_RE.exec(hash);
  if (!m) return hash;
  const rest = m[2].replace(/^\//, "");
  return rest ? `#/${rest}` : "#";
}

export function parseHash(hash: string): Route | null {
  const h = routeBody(hash).replace(/^#\/?/, "");
  const page = /^([a-z][a-z0-9-]*)$/.exec(h);
  if (page && page[1] !== "n") return { view: "summary", id: page[1] };
  const m = /^n\/([^?]+)(?:\?(.*))?$/.exec(h);
  if (!m) return null;
  const params = new URLSearchParams(m[2] ?? "");
  return {
    view: "node",
    id: decodeURIComponent(m[1]),
    anchor: params.get("a") ?? undefined,
    q: params.get("q") ?? undefined,
  };
}

export function routeHash(r: Route, specId: string): string {
  const prefix = `#/s/${encodeURIComponent(specId)}`;
  if (r.view === "summary") return `${prefix}/${r.id}`;
  const p = new URLSearchParams();
  if (r.anchor) p.set("a", r.anchor);
  if (r.q) p.set("q", r.q);
  const qs = p.toString();
  return `${prefix}/n/${encodeURIComponent(r.id)}${qs ? "?" + qs : ""}`;
}

export function useRoute(specId: string, fallback: Route): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash) ?? fallback);
  useEffect(() => {
    setRoute(parseHash(location.hash) ?? fallback);
  }, [specId, fallback]);
  useEffect(() => {
    const on = () =>
      setRoute((prev) => {
        // The outgoing spec stays on screen while the next one loads; leave its route alone.
        const other = SPEC_RE.exec(location.hash);
        if (other && decodeURIComponent(other[1]) !== specId) return prev;
        const next = parseHash(location.hash) ?? fallback;
        return routeHash(next, specId) === routeHash(prev, specId) ? prev : next;
      });
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, [fallback, specId]);
  // Update the route in the same render as the caller's other state (hashchange arrives a task later).
  const go = (r: Route) => {
    const h = routeHash(r, specId);
    setRoute({ ...r });
    if (h !== location.hash) location.hash = h;
  };
  return [route, go];
}
