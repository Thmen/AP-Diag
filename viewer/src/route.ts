import { useEffect, useState } from "react";
import type { Route } from "./types";

export function parseHash(hash: string): Route | null {
  const h = hash.replace(/^#\/?/, "");
  if (h === "matrix") return { view: "matrix" };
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

export function routeHash(r: Route): string {
  if (r.view === "matrix") return "#/matrix";
  const p = new URLSearchParams();
  if (r.anchor) p.set("a", r.anchor);
  if (r.q) p.set("q", r.q);
  const qs = p.toString();
  return `#/n/${encodeURIComponent(r.id)}${qs ? "?" + qs : ""}`;
}

export function useRoute(fallback: Route): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash) ?? fallback);
  useEffect(() => {
    const on = () =>
      setRoute((prev) => {
        const next = parseHash(location.hash) ?? fallback;
        return routeHash(next) === routeHash(prev) ? prev : next;
      });
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, [fallback]);
  // Update the route in the same render as the caller's other state (hashchange arrives a task later).
  const go = (r: Route) => {
    const h = routeHash(r);
    setRoute({ ...r });
    if (h !== location.hash) location.hash = h;
  };
  return [route, go];
}
