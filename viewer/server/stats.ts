/**
 * Usage statistics for the stats page (GET /api/visits/stats?days=N), built from two logs:
 *   - page views: `visits` in annotations.sqlite (one row per URL a tab shows);
 *   - query service: `requests` in kb.sqlite (one row per MCP / REST tool call, or a refused request).
 *
 * Everything is aggregated here in JS over the rows of the period (and the period before it, for deltas); both
 * logs keep 180 days, which stays small enough. Days and hours are China time (UTC+8).
 *
 * Public part: counts only (totals, daily series, hour × weekday, per spec, per tool, status, client families).
 * With an admin token: also pages and clauses, what the query service was asked for, search terms, per-token and
 * per-IP activity with today's quota use, and the latest activity.
 */

import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Access } from "./access";
import type { KbStats } from "./kbStats";

export const PERIODS = [7, 30, 90, 180] as const;
const DAY_MS = 86_400_000;
const CHINA_MS = 8 * 3_600_000;
const ROW_CAP = 300_000;
const DEFAULT_SPEC = "ISO_14229-1-2020";

interface VisitRow {
  at: string;
  path: string;
  session: string;
  source_ip: string;
  user_agent: string | null;
}

interface KbRow {
  at: string;
  day: string;
  source_ip: string;
  iface: string;
  tool: string;
  args: string | null;
  status: string;
  chars: number;
  ms: number | null;
  user_agent: string | null;
  token_id: number | null;
}

// --------------------------------------------------------------------------- time

function china(at: string) {
  const d = new Date(Date.parse(at) + CHINA_MS);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours(), dow: (d.getUTCDay() + 6) % 7 }; // dow 0 = Monday
}

function chinaToday(): string {
  return new Date(Date.now() + CHINA_MS).toISOString().slice(0, 10);
}

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** First UTC instant of a China calendar day, in the same ISO form as visits.at. */
function dayStartUtc(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00+08:00`)).toISOString();
}

// --------------------------------------------------------------------------- clients

/** Family of a User-Agent: browsers for page views, agent / HTTP clients for the query service. */
export function clientFamily(ua: string | null): string {
  const s = ua ?? "";
  if (!s) return "未知";
  if (/cursor/i.test(s)) return "Cursor";
  if (/claude/i.test(s)) return "Claude";
  if (/cline|roo-?code|continue/i.test(s)) return "VS Code 插件";
  if (/python-httpx|httpx|aiohttp|python-requests|python/i.test(s)) return "Python";
  if (/undici|node-fetch|node/i.test(s)) return "Node.js";
  if (/curl\//i.test(s)) return "curl";
  if (/PowerShell|WindowsPowerShell/i.test(s)) return "PowerShell";
  if (/Edg\//.test(s)) return "Edge";
  if (/Firefox\//.test(s)) return "Firefox";
  if (/Chrome\//.test(s)) return "Chrome";
  if (/Safari\//.test(s)) return "Safari";
  return "其他";
}

/** For page views a "Cursor" user agent is the browser built into Cursor. */
function browserFamily(ua: string | null): string {
  const f = clientFamily(ua);
  return f === "Cursor" ? "Cursor 内置浏览器" : f;
}

// --------------------------------------------------------------------------- dataset titles

interface SpecInfo {
  id: string;
  short: string;
  nodes: Map<string, string>; // id -> "num title"
  services: Map<string, string>; // SID -> name
  nrcs: Map<string, string>; // code -> name
  captions: Map<string, string>; // table:23 -> "Table 23 — …"
}

/** Clause titles, service and NRC names of every dataset, reloaded when a dataset is rebuilt. */
class Titles {
  private cache: { stamp: string; specs: SpecInfo[] } | null = null;

  constructor(private dataRoot: string) {}

  private stamp(): string {
    try {
      const ids = (JSON.parse(fs.readFileSync(path.join(this.dataRoot, "catalog.json"), "utf8")) as { specs: { id: string }[] }).specs.map((s) => s.id);
      return ids.map((id) => `${id}:${fs.statSync(path.join(this.dataRoot, id, "index.json")).mtimeMs}`).join("|");
    } catch {
      return "";
    }
  }

  specs(): SpecInfo[] {
    const stamp = this.stamp();
    if (this.cache?.stamp === stamp) return this.cache.specs;
    const out: SpecInfo[] = [];
    try {
      const catalog = JSON.parse(fs.readFileSync(path.join(this.dataRoot, "catalog.json"), "utf8")) as { specs: { id: string; short: string }[] };
      for (const c of catalog.specs) {
        const dir = path.join(this.dataRoot, c.id);
        const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
        const info: SpecInfo = { id: c.id, short: c.short, nodes: new Map(), services: new Map(), nrcs: new Map(), captions: new Map() };
        for (const ch of index.chapters ?? []) {
          const file = JSON.parse(fs.readFileSync(path.join(dir, ch.file), "utf8"));
          for (const n of file.nodes ?? []) info.nodes.set(n.id, `${n.num ? n.num + " " : ""}${n.title}`);
        }
        for (const s of index.services ?? []) info.services.set(s.sid, s.name);
        for (const n of index.nrcs ?? []) if (!n.end) info.nrcs.set(n.code, n.name);
        for (const cap of index.captions ?? []) info.captions.set(cap.id, `${cap.kind === "table" ? "Table" : "Figure"} ${cap.num} — ${cap.title}`);
        out.push(info);
      }
    } catch (e) {
      console.warn(`[stats] 读取数据集标题失败：${(e as Error).message}`);
    }
    this.cache = { stamp, specs: out };
    return out;
  }

  /** Same leniency as the query service (`14229`, `ISO 13400-2`, `uds`, `doip`). */
  resolve(raw: unknown): SpecInfo | undefined {
    const specs = this.specs();
    if (typeof raw !== "string" || !raw.trim()) return undefined;
    const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const alias: Record<string, string> = { uds: "14229", doip: "13400" };
    const key = alias[squash(raw)] ?? squash(raw);
    return specs.find((s) => squash(s.id) === key) ?? (specs.filter((s) => key && squash(s.id).includes(key)).length === 1 ? specs.find((s) => squash(s.id).includes(key)) : undefined);
  }

  byId(id: string): SpecInfo | undefined {
    return this.specs().find((s) => s.id === id);
  }
}

// --------------------------------------------------------------------------- what a row was about

interface Target {
  key: string;
  spec: string | null;
  kind: "clause" | "table" | "figure" | "service" | "nrc" | "page" | "toc" | "summary" | "home" | "specs" | "term";
  label: string;
  /** Viewer hash to open it, when there is one. */
  href: string | null;
}

function hrefOf(spec: string, node: string, anchor?: string): string {
  return `#/s/${encodeURIComponent(spec)}/n/${encodeURIComponent(node)}${anchor ? `?a=${encodeURIComponent(anchor)}` : ""}`;
}

/** 速查 pages by route id; keep in step with SUMMARIES in src/components/Summaries.tsx. */
const SUMMARY_PAGES: Record<string, string> = { matrix: "服务 × NRC 矩阵" };

/** The page a visit showed: spec + clause (or a 速查 page / start page). */
function pageTarget(titles: Titles, urlPath: string): Target {
  const hash = urlPath.includes("#") ? urlPath.slice(urlPath.indexOf("#")) : "";
  const m = /^#\/s\/([^/?]+)(.*)$/.exec(hash);
  const raw = m ? decodeURIComponent(m[1]) : DEFAULT_SPEC;
  const spec = titles.resolve(raw)?.id ?? raw;
  const rest = m ? m[2] : hash.replace(/^#/, "");
  const info = titles.byId(spec);
  const node = /^\/n\/([^?]+)/.exec(rest);
  if (node) {
    const id = decodeURIComponent(node[1]);
    return { key: `${spec}|n|${id}`, spec, kind: "clause", label: info?.nodes.get(id) ?? id, href: hrefOf(spec, id) };
  }
  const page = /^\/([a-z][a-z0-9-]*)(?:[?#]|$)/.exec(rest)?.[1];
  if (page && Object.hasOwn(SUMMARY_PAGES, page))
    return { key: `${spec}|${page}`, spec, kind: "summary", label: SUMMARY_PAGES[page], href: `#/s/${encodeURIComponent(spec)}/${page}` };
  return { key: `${spec}|home`, spec, kind: "home", label: "起始页", href: `#/s/${encodeURIComponent(spec)}/n/1` };
}

function parseArgs(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {}; // cut at 500 characters by the service
  }
}

const code2 = (v: unknown) => {
  const m = /^\s*(?:0x|\$)?([0-9a-f]{1,2})(?:h|\u2081\u2086)?\s*$/i.exec(String(v ?? ""));
  return m ? m[1].toUpperCase().padStart(2, "0") : null;
};

/** What a query-service call asked for. Search terms are reported separately. */
function kbTarget(titles: Titles, tool: string, a: Record<string, unknown>): Target | null {
  const name = tool.replace(/^resource:/, "");
  const explicit = titles.resolve(a.spec);
  const spec = explicit ?? (["get_service", "get_nrc"].includes(name) ? titles.byId(DEFAULT_SPEC) : undefined);
  const sid = spec?.id ?? null;
  if (name === "get_clause" || name === "clause") {
    const id = String(a.clause ?? "");
    return { key: `${sid}|n|${id}`, spec: sid, kind: "clause", label: spec?.nodes.get(id) ?? id, href: sid ? hrefOf(sid, id) : null };
  }
  if (name === "get_table") {
    const kind = a.kind === "figure" ? "figure" : "table";
    const id = `${kind}:${String(a.num ?? "").toUpperCase()}`;
    return { key: `${sid}|${id}`, spec: sid, kind, label: spec?.captions.get(id) ?? id, href: null };
  }
  if (name === "get_service") {
    const c = code2(a.sid);
    return { key: `${sid}|sid|${c}`, spec: sid, kind: "service", label: `0x${c ?? "?"} ${spec?.services.get(c ?? "") ?? ""}`.trim(), href: null };
  }
  if (name === "get_nrc") {
    const c = code2(a.code);
    return { key: `${sid}|nrc|${c}`, spec: sid, kind: "nrc", label: `NRC 0x${c ?? "?"} ${spec?.nrcs.get(c ?? "") ?? ""}`.trim(), href: null };
  }
  if (name === "get_page_text" || name === "page") return { key: `${sid}|p|${a.page}`, spec: sid, kind: "page", label: `PDF 第 ${a.page} 页`, href: null };
  if (name === "get_toc") return { key: `${sid}|toc|${a.clause ?? ""}`, spec: sid, kind: "toc", label: `目录 ${a.clause ? String(a.clause) : "（全书）"}`, href: null };
  if (name === "get_term") return { key: `${sid}|term|${String(a.term ?? "").toLowerCase()}`, spec: sid, kind: "term", label: `术语 ${a.term ?? ""}`, href: null };
  if (name === "list_specs") return { key: "specs", spec: null, kind: "specs", label: "规范列表", href: null };
  return null;
}

// --------------------------------------------------------------------------- aggregation helpers

function count<K>(m: Map<K, number>, k: K, n = 1) {
  m.set(k, (m.get(k) ?? 0) + n);
}

function top<K>(m: Map<K, number>, n: number): [K, number][] {
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
}

function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

const isCall = (r: KbRow) => !r.tool.startsWith("/");

// --------------------------------------------------------------------------- service

export const LIVE_SCALES = ["hour", "day", "month"] as const;
export type LiveScale = (typeof LIVE_SCALES)[number];

/**
 * Buckets of a live scale, on the China clock: the last 60 minutes, 24 hours or 30 days, the last bucket holding now.
 * China time has no DST, so whole-hour and whole-day steps stay aligned.
 */
function liveBuckets(scale: LiveScale, now: number) {
  const step = scale === "hour" ? 60_000 : scale === "day" ? 3_600_000 : DAY_MS;
  const n = scale === "hour" ? 60 : scale === "day" ? 24 : 30;
  const end = scale === "month" ? Date.parse(`${chinaToday()}T00:00:00+08:00`) + DAY_MS : Math.floor(now / step) * step + step;
  const start = end - n * step;
  const iso = (t: number) => new Date(t + CHINA_MS).toISOString();
  const buckets = Array.from({ length: n }, (_, i) => {
    const s = iso(start + i * step);
    return {
      t: scale === "month" ? s.slice(5, 10) : s.slice(11, 16),
      tip: scale === "hour" ? s.slice(11, 16) : scale === "day" ? `${s.slice(5, 10)} ${s.slice(11, 16)}` : s.slice(0, 10),
      views: 0,
      mcp: 0,
      rest: 0,
    };
  });
  return { start, step, buckets, at: (t: number) => Math.min(n - 1, Math.floor((t - start) / step)) };
}

export class Stats {
  private titles: Titles;

  constructor(
    private visits: DatabaseSync,
    private kb: KbStats,
    dataRoot: string,
    private access: Access | null = null,
  ) {
    this.titles = new Titles(dataRoot);
  }

  build(days: number, full: boolean) {
    const today = chinaToday();
    const from = addDays(today, -(days - 1));
    const prevFrom = addDays(from, -days);
    const dayList = Array.from({ length: days }, (_, i) => addDays(from, i));
    const visits = this.visits
      .prepare("SELECT at, path, session, source_ip, user_agent FROM visits WHERE at >= ? ORDER BY id LIMIT ?")
      .all(dayStartUtc(prevFrom), ROW_CAP) as unknown as VisitRow[];
    const kbAll = this.kb.rows<KbRow>(
      `SELECT at, day, source_ip, iface, tool, args, status, chars, ms, user_agent, ${this.kb.tokenColumn()} FROM requests WHERE day >= ? ORDER BY id LIMIT ?`,
      prevFrom,
      ROW_CAP,
    );
    const kbOn = kbAll !== null;
    const kbRows = kbAll ?? [];

    // ---- split current / previous period
    const cur: (VisitRow & { day: string; hour: number; dow: number })[] = [];
    const prev = { views: 0, ips: new Set<string>(), sessions: new Set<string>() };
    for (const v of visits) {
      const t = china(v.at);
      if (t.day >= from) cur.push({ ...v, ...t });
      else {
        prev.views++;
        prev.ips.add(v.source_ip);
        prev.sessions.add(v.session);
      }
    }
    const kbCur: (KbRow & { hour: number; dow: number })[] = [];
    const kbPrev = { mcp: 0, rest: 0 };
    for (const r of kbRows) {
      if (r.day >= from) kbCur.push({ ...r, ...china(r.at) });
      else if (isCall(r)) r.iface === "mcp" ? kbPrev.mcp++ : kbPrev.rest++;
    }
    const calls = kbCur.filter(isCall);

    // ---- totals
    const ips = new Set(cur.map((v) => v.source_ip));
    const sessions = new Set(cur.map((v) => v.session));
    const ms = calls.map((r) => r.ms).filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
    const todayViews = cur.filter((v) => v.day === today);
    const todayCalls = calls.filter((r) => r.day === today);
    const totals = {
      views: cur.length,
      viewsPrev: prev.views,
      ips: ips.size,
      ipsPrev: prev.ips.size,
      sessions: sessions.size,
      sessionsPrev: prev.sessions.size,
      pagesPerSession: sessions.size ? cur.length / sessions.size : 0,
      mcp: calls.filter((r) => r.iface === "mcp").length,
      mcpPrev: kbPrev.mcp,
      rest: calls.filter((r) => r.iface === "rest").length,
      restPrev: kbPrev.rest,
      kbIps: new Set(calls.map((r) => r.source_ip)).size,
      kbErrors: calls.filter((r) => r.status !== "ok").length,
      kbDenied: kbCur.length - calls.length,
      kbChars: calls.reduce((s, r) => s + (r.chars || 0), 0),
      kbAvgMs: ms.length ? ms.reduce((s, x) => s + x, 0) / ms.length : null,
      kbP95Ms: quantile(ms, 0.95),
      today: {
        views: todayViews.length,
        ips: new Set(todayViews.map((v) => v.source_ip)).size,
        mcp: todayCalls.filter((r) => r.iface === "mcp").length,
        rest: todayCalls.filter((r) => r.iface === "rest").length,
      },
    };

    // ---- daily series and hour × weekday
    const daily = new Map(dayList.map((d) => [d, { day: d, views: 0, ips: new Set<string>(), sessions: new Set<string>(), mcp: 0, rest: 0, errors: 0 }]));
    const heatViews = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
    const heatKb = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
    for (const v of cur) {
      const d = daily.get(v.day);
      if (d) {
        d.views++;
        d.ips.add(v.source_ip);
        d.sessions.add(v.session);
      }
      heatViews[v.dow][v.hour]++;
    }
    for (const r of calls) {
      const d = daily.get(r.day);
      if (d) {
        r.iface === "mcp" ? d.mcp++ : d.rest++;
        if (r.status !== "ok") d.errors++;
      }
      heatKb[r.dow][r.hour]++;
    }

    // ---- per spec, per tool, status, clients
    const specViews = new Map<string, number>();
    const specCalls = new Map<string, number>();
    const pageTargets = new Map<string, { t: Target; views: number; ips: Set<string> }>();
    for (const v of cur) {
      const t = pageTarget(this.titles, v.path);
      count(specViews, t.spec ?? "—");
      const p = pageTargets.get(t.key) ?? { t, views: 0, ips: new Set<string>() };
      p.views++;
      p.ips.add(v.source_ip);
      pageTargets.set(t.key, p);
    }
    const tools = new Map<string, { iface: string; tool: string; calls: number; errors: number; chars: number; ms: number[] }>();
    const statuses = new Map<string, number>();
    const kbTargets = new Map<string, { t: Target; calls: number; mcp: number }>();
    const queries = new Map<string, { q: string; n: number; last: string; spec: string | null }>();
    for (const r of kbCur) {
      count(statuses, r.status);
      if (!isCall(r)) continue;
      const key = `${r.iface}|${r.tool}`;
      const s = tools.get(key) ?? { iface: r.iface, tool: r.tool, calls: 0, errors: 0, chars: 0, ms: [] };
      s.calls++;
      if (r.status !== "ok") s.errors++;
      s.chars += r.chars || 0;
      if (typeof r.ms === "number") s.ms.push(r.ms);
      tools.set(key, s);
      const a = parseArgs(r.args);
      const spec = this.titles.resolve(a.spec)?.id ?? null;
      count(specCalls, spec ?? (["get_service", "get_nrc"].includes(r.tool) ? DEFAULT_SPEC : "不限"));
      if (r.tool === "search" && typeof a.q === "string") {
        const q = a.q.trim();
        const k = q.toLowerCase();
        const e = queries.get(k) ?? { q, n: 0, last: r.at, spec };
        e.n++;
        if (r.at > e.last) e.last = r.at;
        queries.set(k, e);
      } else {
        const t = kbTarget(this.titles, r.tool, a);
        if (t) {
          const e = kbTargets.get(t.key) ?? { t, calls: 0, mcp: 0 };
          e.calls++;
          if (r.iface === "mcp") e.mcp++;
          kbTargets.set(t.key, e);
        }
      }
    }
    const pageClients = new Map<string, number>();
    for (const v of cur) count(pageClients, browserFamily(v.user_agent));
    const kbClients = new Map<string, number>();
    for (const r of calls) count(kbClients, clientFamily(r.user_agent));

    const specName = (id: string) => this.titles.byId(id)?.short ?? id;
    const specRows = [...new Set([...specViews.keys(), ...specCalls.keys()])]
      .map((id) => ({ spec: id, label: specName(id), views: specViews.get(id) ?? 0, calls: specCalls.get(id) ?? 0 }))
      .sort((a, b) => b.views + b.calls - (a.views + a.calls));

    const pub = {
      period: { days, from, to: today, periods: PERIODS },
      generatedAt: new Date().toISOString(),
      kbAvailable: kbOn,
      quotaChars: Number(process.env.KB_DAILY_CHARS || 2_000_000),
      totals,
      daily: [...daily.values()].map((d) => ({ day: d.day, views: d.views, ips: d.ips.size, sessions: d.sessions.size, mcp: d.mcp, rest: d.rest, errors: d.errors })),
      heat: { views: heatViews, kb: heatKb },
      specs: specRows,
      tools: [...tools.values()]
        .map((t) => {
          const sorted = t.ms.sort((a, b) => a - b);
          return {
            iface: t.iface, tool: t.tool, calls: t.calls, errors: t.errors, chars: t.chars,
            avgMs: sorted.length ? sorted.reduce((s, x) => s + x, 0) / sorted.length : null,
            p95Ms: quantile(sorted, 0.95),
          };
        })
        .sort((a, b) => b.calls - a.calls),
      statuses: top(statuses, 20).map(([status, n]) => ({ status, n })),
      clients: {
        pages: top(pageClients, 10).map(([name, n]) => ({ name, n })),
        kb: top(kbClients, 10).map(([name, n]) => ({ name, n })),
      },
    };
    if (!full) return { ...pub, full: false as const };

    // ---- detail: pages, query targets, search terms, sources, recent
    const pages = [...pageTargets.values()]
      .sort((a, b) => b.views - a.views)
      .slice(0, 25)
      .map((p) => ({ ...p.t, specLabel: p.t.spec ? specName(p.t.spec) : "", views: p.views, ips: p.ips.size }));
    const targets = [...kbTargets.values()]
      .sort((a, b) => b.calls - a.calls)
      .slice(0, 25)
      .map((e) => ({ ...e.t, specLabel: e.t.spec ? specName(e.t.spec) : "", calls: e.calls, mcp: e.mcp }));
    const terms = [...queries.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1)).slice(0, 25)
      .map((e) => ({ ...e, specLabel: e.spec ? specName(e.spec) : "全部" }));

    type Src = { ip: string; views: number; sessions: Set<string>; mcp: number; rest: number; errors: number; denied: number; chars: number; todayChars: number; last: string; clients: Map<string, number> };
    const src = new Map<string, Src>();
    const of = (ip: string) => {
      let s = src.get(ip);
      if (!s) src.set(ip, (s = { ip, views: 0, sessions: new Set(), mcp: 0, rest: 0, errors: 0, denied: 0, chars: 0, todayChars: 0, last: "", clients: new Map() }));
      return s;
    };
    for (const v of cur) {
      const s = of(v.source_ip);
      s.views++;
      s.sessions.add(v.session);
      if (v.at > s.last) s.last = v.at;
      count(s.clients, browserFamily(v.user_agent));
    }
    for (const r of kbCur) {
      const s = of(r.source_ip);
      if (!isCall(r)) s.denied++;
      else {
        r.iface === "mcp" ? s.mcp++ : s.rest++;
        if (r.status !== "ok") s.errors++;
        s.chars += r.chars || 0;
        if (r.day === today) s.todayChars += r.chars || 0;
        count(s.clients, clientFamily(r.user_agent));
      }
      const iso = new Date(Date.parse(r.at)).toISOString();
      if (iso > s.last) s.last = iso;
    }
    const sources = [...src.values()]
      .sort((a, b) => b.views + b.mcp + b.rest - (a.views + a.mcp + a.rest))
      .slice(0, 60)
      .map((s) => ({
        ip: s.ip, views: s.views, sessions: s.sessions.size, mcp: s.mcp, rest: s.rest, errors: s.errors, denied: s.denied,
        chars: s.chars, todayChars: s.todayChars, last: s.last, clients: top(s.clients, 3).map(([k]) => k),
      }));

    // Query-service use per token (quota is per token since the admin panel); rows from before carry no token.
    const labels = this.access?.labels() ?? new Map();
    type Tok = { calls: number; errors: number; chars: number; todayChars: number; ips: Set<string>; last: string };
    const tok = new Map<number, Tok>();
    for (const r of kbCur) {
      if (r.token_id === null || r.token_id === undefined || !isCall(r)) continue;
      const id = Number(r.token_id);
      const s = tok.get(id) ?? (tok.set(id, { calls: 0, errors: 0, chars: 0, todayChars: 0, ips: new Set(), last: "" }), tok.get(id)!);
      s.calls++;
      if (r.status !== "ok") s.errors++;
      s.chars += r.chars || 0;
      if (r.day === today) s.todayChars += r.chars || 0;
      s.ips.add(r.source_ip);
      const iso = new Date(Date.parse(r.at)).toISOString();
      if (iso > s.last) s.last = iso;
    }
    const tokens = [...tok]
      .map(([id, s]) => {
        const l = labels.get(id);
        return {
          tokenId: id, label: l?.label ?? `口令 #${id}`, group: l?.group ?? "", role: l?.role ?? null, shared: l ? !l.holder : false,
          calls: s.calls, errors: s.errors, chars: s.chars, todayChars: s.todayChars, quota: l?.dailyChars ?? null, ips: s.ips.size, last: s.last,
        };
      })
      .sort((a, b) => b.calls - a.calls)
      .slice(0, 60);
    const whoOf = (id: number | null) => (id === null || id === undefined ? "" : labels.get(Number(id))?.label ?? `口令 #${id}`);

    const recentPages = cur.slice(-150).map((v) => {
      const t = pageTarget(this.titles, v.path);
      return { at: new Date(Date.parse(v.at)).toISOString(), kind: "page" as const, ip: v.source_ip, who: "", client: browserFamily(v.user_agent), what: t.label, spec: t.spec ? specName(t.spec) : "", href: t.href, status: "ok", chars: null as number | null, ms: null as number | null };
    });
    const recentKb = kbCur.slice(-150).map((r) => {
      const a = parseArgs(r.args);
      const t = isCall(r) ? kbTarget(this.titles, r.tool, a) : null;
      const what = !isCall(r) ? `被拒：${r.tool}` : r.tool === "search" ? `search “${String(a.q ?? "")}”` : `${r.tool.replace(/^get_/, "")} ${t?.label ?? ""}`.trim();
      return { at: new Date(Date.parse(r.at)).toISOString(), kind: (r.iface === "mcp" ? "mcp" : "rest") as "mcp" | "rest", ip: r.source_ip, who: whoOf(r.token_id), client: clientFamily(r.user_agent), what, spec: t?.spec ? specName(t.spec) : "", href: t?.href ?? null, status: r.status, chars: isCall(r) ? r.chars : null, ms: r.ms };
    });
    const recent = [...recentPages, ...recentKb].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 150);

    return { ...pub, full: true as const, pages, targets, terms, tokens, sources, recent };
  }

  /**
   * Recent activity at one scale (last hour per minute, last day per hour, last month per day): who was active in
   * that span (a tab that reported a page, or a client IP that called the query service) and what they read.
   * Page views are only reported on navigation, so a reader who stays on one page counts once.
   */
  live(scale: LiveScale, full: boolean) {
    const now = Date.now();
    const { start, buckets, at } = liveBuckets(scale, now);
    const visits = (this.visits
      .prepare("SELECT at, path, session, source_ip, user_agent FROM visits WHERE at >= ? ORDER BY id LIMIT ?")
      .all(new Date(start).toISOString(), ROW_CAP) as unknown as VisitRow[]).filter((v) => Date.parse(v.at) >= start);
    const kbRaw = this.kb.rows<KbRow>(
      `SELECT at, day, source_ip, iface, tool, args, status, chars, ms, user_agent, ${this.kb.tokenColumn()} FROM requests WHERE day >= ? ORDER BY id LIMIT ?`,
      new Date(start + CHINA_MS).toISOString().slice(0, 10),
      ROW_CAP,
    );
    const kb = (kbRaw ?? []).filter((r) => isCall(r) && Date.parse(r.at) >= start);

    for (const v of visits) buckets[at(Date.parse(v.at))].views++;
    for (const r of kb) buckets[at(Date.parse(r.at))][r.iface === "mcp" ? "mcp" : "rest"]++;

    // Tabs and query clients (by interface and IP) active in the span.
    const tabs = new Map<string, VisitRow>();
    for (const v of visits) tabs.set(v.session, v);
    const clients = new Map<string, KbRow>();
    for (const r of kb) clients.set(`${r.iface}|${r.source_ip}`, r);
    const mcp = [...clients.values()].filter((r) => r.iface === "mcp");
    const rest = [...clients.values()].filter((r) => r.iface !== "mcp");

    const specOf = new Map<string, number>();
    const pageOf = new Map<string, { t: Target; n: number }>();
    for (const v of visits) {
      const t = pageTarget(this.titles, v.path);
      count(specOf, t.spec ?? "—");
      const e = pageOf.get(t.key) ?? { t, n: 0 };
      e.n++;
      pageOf.set(t.key, e);
    }
    const kinds = new Map<string, number>();
    for (const v of tabs.values()) count(kinds, browserFamily(v.user_agent));
    for (const r of clients.values()) count(kinds, clientFamily(r.user_agent));
    const specName = (id: string) => this.titles.byId(id)?.short ?? id;

    const out = {
      scale,
      scales: LIVE_SCALES,
      generatedAt: new Date(now).toISOString(),
      kbAvailable: kbRaw !== null,
      views: visits.length,
      active: { total: tabs.size + clients.size, pages: tabs.size, mcp: mcp.length, rest: rest.length },
      buckets,
      specs: top(specOf, 10).map(([id, n]) => ({ spec: id, label: specName(id), n })),
      clients: top(kinds, 10).map(([name, n]) => ({ name, n })),
      full,
    };
    if (!full) return out;
    const ips = new Map<string, { ip: string; tabs: number; mcp: number; rest: number }>();
    const ipOf = (ip: string) => ips.get(ip) ?? (ips.set(ip, { ip, tabs: 0, mcp: 0, rest: 0 }), ips.get(ip)!);
    for (const v of tabs.values()) ipOf(v.source_ip).tabs++;
    for (const r of clients.values()) ipOf(r.source_ip)[r.iface === "mcp" ? "mcp" : "rest"]++;
    return {
      ...out,
      pages: [...pageOf.values()]
        .sort((a, b) => b.n - a.n)
        .slice(0, 20)
        .map((e) => ({ key: e.t.key, label: e.t.label, specLabel: e.t.spec ? specName(e.t.spec) : "", href: e.t.href, n: e.n })),
      ips: [...ips.values()].sort((a, b) => b.tabs + b.mcp + b.rest - (a.tabs + a.mcp + a.rest)).slice(0, 20),
    };
  }
}
