import { storedToken } from "./auth";

/** Query-service calls of one interface (tool calls; `denied` = refused before reaching a tool). */
export interface KbIfaceSummary {
  calls: number;
  today: number;
  ips: number;
  todayIps: number;
  denied: number;
}

/** Counts visible to anyone who can open the viewer. No IP addresses. `kb` is null until the query service has run. */
export interface VisitSummary {
  views: number;
  ips: number;
  sessions: number;
  today: number;
  todayIps: number;
  kb: { mcp: KbIfaceSummary; rest: KbIfaceSummary } | null;
}

/** GET /api/visits/stats (server/stats.ts). The `full` part needs an admin token. */
export interface StatsData {
  period: { days: number; from: string; to: string; periods: number[] };
  generatedAt: string;
  kbAvailable: boolean;
  quotaChars: number;
  totals: {
    views: number;
    viewsPrev: number;
    ips: number;
    ipsPrev: number;
    sessions: number;
    sessionsPrev: number;
    pagesPerSession: number;
    mcp: number;
    mcpPrev: number;
    rest: number;
    restPrev: number;
    kbIps: number;
    kbErrors: number;
    kbDenied: number;
    kbChars: number;
    kbAvgMs: number | null;
    kbP95Ms: number | null;
    today: { views: number; ips: number; mcp: number; rest: number };
  };
  daily: { day: string; views: number; ips: number; sessions: number; mcp: number; rest: number; errors: number }[];
  /** [weekday 0 = Monday][hour], China time */
  heat: { views: number[][]; kb: number[][] };
  specs: { spec: string; label: string; views: number; calls: number }[];
  tools: { iface: string; tool: string; calls: number; errors: number; chars: number; avgMs: number | null; p95Ms: number | null }[];
  statuses: { status: string; n: number }[];
  clients: { pages: { name: string; n: number }[]; kb: { name: string; n: number }[] };
  full: boolean;
  pages?: (StatsTarget & { views: number; ips: number })[];
  targets?: (StatsTarget & { calls: number; mcp: number })[];
  terms?: { q: string; n: number; last: string; specLabel: string }[];
  tokens?: {
    tokenId: number;
    label: string;
    group: string;
    role: string | null;
    shared: boolean;
    calls: number;
    errors: number;
    chars: number;
    todayChars: number;
    /** The token's own daily quota; null = the default `quotaChars`. */
    quota: number | null;
    ips: number;
    last: string;
  }[];
  sources?: {
    ip: string;
    views: number;
    sessions: number;
    mcp: number;
    rest: number;
    errors: number;
    denied: number;
    chars: number;
    todayChars: number;
    last: string;
    clients: string[];
  }[];
  recent?: {
    at: string;
    kind: "page" | "mcp" | "rest";
    ip: string;
    /** Label of the token a query-service call used ("" for pages and refused calls). */
    who: string;
    client: string;
    what: string;
    spec: string;
    href: string | null;
    status: string;
    chars: number | null;
    ms: number | null;
  }[];
}

/** GET /api/visits/live (server/stats.ts `live`). `pages` / `ips` need an admin token. */
export type LiveScale = "hour" | "day" | "month";

export interface LiveData {
  scale: LiveScale;
  scales: LiveScale[];
  generatedAt: string;
  kbAvailable: boolean;
  /** Page views in the span. */
  views: number;
  active: { total: number; pages: number; mcp: number; rest: number };
  /** Per minute (hour), per hour (day) or per day (month), China time; `tip` is the full bucket time. */
  buckets: { t: string; tip: string; views: number; mcp: number; rest: number }[];
  specs: { spec: string; label: string; n: number }[];
  clients: { name: string; n: number }[];
  full: boolean;
  pages?: { key: string; label: string; specLabel: string; href: string | null; n: number }[];
  ips?: { ip: string; tabs: number; mcp: number; rest: number }[];
}

export interface StatsTarget {
  key: string;
  spec: string | null;
  specLabel: string;
  kind: string;
  label: string;
  href: string | null;
}

const SESSION_KEY = "viewer.visit.session";
let lastSent = "";

function sessionId(): string {
  let s = sessionStorage.getItem(SESSION_KEY) ?? "";
  if (!/^[A-Za-z0-9_-]{8,32}$/.test(s)) {
    // Not randomUUID: browsers only expose it on HTTPS or localhost, and the LAN reader is plain http://<ip>.
    s = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(SESSION_KEY, s);
  }
  return s;
}

/** Tells the server which URL this tab is showing. Failures are ignored: reading the spec must not depend on the counter. */
export function reportVisit(path: string): void {
  const clean = path.replace(/[\u0000-\u001F\u007F]/g, "").slice(0, 240);
  if (!clean.startsWith("/") || /\s/.test(clean)) return;
  const sig = `${sessionId()}\n${clean}`;
  if (sig === lastSent) return;
  lastSent = sig;
  void fetch("/api/visits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: clean, session: sessionId() }),
    keepalive: true,
  })
    .then((res) => {
      if (res.ok) dispatchEvent(new Event("viewer-visit"));
    })
    .catch(() => {});
}

export async function loadSummary(): Promise<VisitSummary | null> {
  try {
    const res = await fetch("/api/visits");
    if (!res.ok) return null;
    return (await res.json()) as VisitSummary;
  } catch {
    return null;
  }
}

/**
 * Stats for the last `days` days. With an admin token (when `withToken`) the response carries the detail part; a
 * rejected or non-admin token falls back to the public counts so the page still shows something.
 */
export function loadStats(days: number, withToken: boolean): Promise<StatsData> {
  return getStats<StatsData>(`/api/visits/stats?days=${days}`, withToken);
}

export function loadLive(scale: LiveScale, withToken: boolean): Promise<LiveData> {
  return getStats<LiveData>(`/api/visits/live?scale=${scale}`, withToken);
}

async function getStats<T>(url: string, withToken: boolean): Promise<T> {
  const token = withToken ? storedToken() : null;
  const get = (auth: boolean) => fetch(url, auth && token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  let res = await get(true);
  if ((res.status === 401 || res.status === 403) && token) res = await get(false);
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${res.status}`);
  return (await res.json()) as T;
}
