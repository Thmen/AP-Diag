/**
 * Annotation API for the viewer, mounted as Vite middleware at /api/annotations (dev and preview).
 *
 * Storage: one SQLite file (node:sqlite, no native dependency)
 *   annotations        one row per annotation, soft-deleted via deleted_at
 *   annotation_events  append-only audit trail (create / resolve / reopen / delete) with actor, IP and time
 *   visits             one row per page view (path, session, source IP, time); counts are public, IP detail needs the token
 * The visit endpoints also report query-service (MCP / REST) calls, read-only from its audit log (kbStats.ts);
 * GET /api/visits/stats and /api/visits/live build the stats page (stats.ts).
 *
 * Access: every request needs `Authorization: Bearer <shared token>`. The token comes from
 * ANNOTATION_TOKEN or, if unset, from <dataDir>/annotation-token.txt (generated on first start).
 * The server records the source IP and user agent of each write; the API never returns them.
 *
 * Abuse limits (per client IP, in memory): 240 requests/min, 20 writes/min, and a 10 minute lock
 * after 8 failed token checks within 10 minutes. Request bodies are capped at 8 KB.
 *
 * Environment: ANNOTATIONS_DB (database file), ANNOTATION_TOKEN, ANNOTATION_TRUST_PROXY=1
 * (take the client IP from X-Forwarded-For; only behind a proxy you control).
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Plugin } from "vite";
import { KbStats } from "./kbStats";
import { LIVE_WINDOWS, PERIODS, Stats } from "./stats";

export interface AnnotationOptions {
  /** Directory for the database and the token file (git-ignored). */
  dataDir: string;
}

const MOUNT = "/api/annotations";
const VISITS = "/api/visits";
const BODY_LIMIT = 8 * 1024;
const MAX_TEXT = 2000;
const MAX_NAME = 32;
const LIST_LIMIT = 5000;
const REQ_PER_MIN = 240;
const WRITES_PER_MIN = 20;
const FAILS_BEFORE_LOCK = 8;
const FAIL_WINDOW_MS = 10 * 60_000;
const LOCK_MS = 10 * 60_000;

const KEY_RE = /^[A-Za-z0-9:_.-]{1,64}#\d{1,5}$/;
const DATASET_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const HASH_RE = /^[0-9a-f]{8}$/;
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS annotations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  dataset     TEXT    NOT NULL,                 -- viewer dataset id, e.g. ISO_14229-1-2020
  root        TEXT    NOT NULL,                 -- top-level clause of the node (10, A, front:foreword)
  node        TEXT    NOT NULL,                 -- clause id, e.g. 10.4.1
  block       INTEGER NOT NULL,                 -- body block index inside the node
  key         TEXT    NOT NULL,                 -- node#block, same key as the translation memory
  source_hash TEXT,                             -- fingerprint of the English block when annotated
  page        INTEGER,                          -- PDF page of the block
  lang        TEXT,                             -- reading mode when written: en | zh | bi
  body        TEXT    NOT NULL,
  author      TEXT    NOT NULL,
  status      TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at  TEXT    NOT NULL,                 -- UTC, ISO 8601
  updated_at  TEXT    NOT NULL,
  source_ip   TEXT    NOT NULL,
  user_agent  TEXT,
  deleted_at  TEXT
);
CREATE INDEX IF NOT EXISTS ix_annotations_root ON annotations (dataset, root);
CREATE INDEX IF NOT EXISTS ix_annotations_key  ON annotations (dataset, key);
CREATE TABLE IF NOT EXISTS annotation_events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  annotation_id INTEGER NOT NULL REFERENCES annotations (id),
  action        TEXT    NOT NULL,               -- create | resolve | reopen | delete
  actor         TEXT    NOT NULL,
  at            TEXT    NOT NULL,
  source_ip     TEXT    NOT NULL,
  detail        TEXT
);
CREATE INDEX IF NOT EXISTS ix_events_annotation ON annotation_events (annotation_id);
CREATE TABLE IF NOT EXISTS visits (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT    NOT NULL,                  -- UTC, ISO 8601
  path       TEXT    NOT NULL,                  -- pathname + hash the browser reported
  session    TEXT    NOT NULL,                  -- random id kept in the tab, not a login
  source_ip  TEXT    NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS ix_visits_at ON visits (at);
CREATE INDEX IF NOT EXISTS ix_visits_session ON visits (session, path);
PRAGMA user_version = 2;
`;

/** Bucket a stored UTC timestamp into a calendar day in China (UTC+8), where this viewer is used. */
const DAY = "date(replace(substr(at, 1, 19), 'T', ' '), '+8 hours')";
const KEEP_DAYS = 180;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

// --------------------------------------------------------------------------- token

function loadToken(dataDir: string): { token: string; where: string; created: boolean } {
  const fromEnv = process.env.ANNOTATION_TOKEN?.trim();
  if (fromEnv) {
    if (fromEnv.length < 8) throw new Error("ANNOTATION_TOKEN must be at least 8 characters");
    return { token: fromEnv, where: "环境变量 ANNOTATION_TOKEN", created: false };
  }
  const file = path.join(dataDir, "annotation-token.txt");
  if (fs.existsSync(file)) {
    const token = fs.readFileSync(file, "utf8").trim();
    if (token.length >= 16) return { token, where: file, created: false };
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const token = randomBytes(18).toString("base64url");
  fs.writeFileSync(file, token + "\n", { mode: 0o600 });
  return { token, where: file, created: true };
}

const digest = (s: string) => createHash("sha256").update(s).digest();

function tokenOk(header: string | undefined, token: string): boolean {
  const m = /^Bearer (.+)$/.exec(header ?? "");
  return !!m && timingSafeEqual(digest(m[1]), digest(token));
}

// --------------------------------------------------------------------------- rate limits

class Limits {
  private hits = new Map<string, number[]>();
  private fails = new Map<string, { times: number[]; until: number }>();

  allow(bucket: string, limit: number, windowMs: number, now: number): boolean {
    const recent = (this.hits.get(bucket) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      this.hits.set(bucket, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(bucket, recent);
    return true;
  }

  lockedFor(ip: string, now: number): number {
    return Math.max(0, Math.ceil(((this.fails.get(ip)?.until ?? 0) - now) / 1000));
  }

  fail(ip: string, now: number): void {
    const f = this.fails.get(ip) ?? { times: [], until: 0 };
    f.times = f.times.filter((t) => now - t < FAIL_WINDOW_MS);
    f.times.push(now);
    if (f.times.length >= FAILS_BEFORE_LOCK) {
      f.until = now + LOCK_MS;
      f.times = [];
    }
    this.fails.set(ip, f);
  }

  prune(now: number): void {
    for (const [k, v] of this.hits) if (!v.some((t) => now - t < 60_000)) this.hits.delete(k);
    for (const [k, v] of this.fails) if (v.until < now && !v.times.some((t) => now - t < FAIL_WINDOW_MS)) this.fails.delete(k);
  }
}

// --------------------------------------------------------------------------- store

interface Row {
  id: number;
  dataset: string;
  root: string;
  node: string;
  block: number;
  key: string;
  source_hash: string | null;
  page: number | null;
  lang: string | null;
  body: string;
  author: string;
  status: "open" | "resolved";
  created_at: string;
  updated_at: string;
}

const COLUMNS = "id, dataset, root, node, block, key, source_hash, page, lang, body, author, status, created_at, updated_at";

/** Public shape: no IP address, no user agent. */
function toApi(r: Row) {
  return {
    id: Number(r.id),
    dataset: r.dataset,
    root: r.root,
    node: r.node,
    block: Number(r.block),
    key: r.key,
    sourceHash: r.source_hash,
    page: r.page === null ? null : Number(r.page),
    lang: r.lang,
    body: r.body,
    author: r.author,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

class Store {
  /** Also read by the stats page (stats.ts). */
  readonly db: DatabaseSync;

  constructor(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;");
    this.db.exec(SCHEMA);
    const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
    this.db.prepare("DELETE FROM visits WHERE at < ?").run(cutoff);
  }

  close() {
    this.db.close();
  }

  /** Records a page view. The same tab reporting the same path within a minute is ignored. */
  recordVisit(path: string, session: string, ip: string, ua: string | null, at: string): boolean {
    const since = new Date(Date.now() - 60_000).toISOString();
    const dup = this.db.prepare("SELECT 1 AS x FROM visits WHERE session = ? AND path = ? AND at > ?").get(session, path, since);
    if (dup) return false;
    this.run("INSERT INTO visits (at, path, session, source_ip, user_agent) VALUES (?, ?, ?, ?, ?)", at, path, session, ip, ua);
    return true;
  }

  visitSummary() {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const one = (sql: string, ...args: SQLInputValue[]) => Number((this.db.prepare(sql).get(...args) as { n: number }).n);
    return {
      views: one("SELECT count(*) AS n FROM visits"),
      ips: one("SELECT count(DISTINCT source_ip) AS n FROM visits"),
      sessions: one("SELECT count(DISTINCT session) AS n FROM visits"),
      today: one(`SELECT count(*) AS n FROM visits WHERE ${DAY} = ?`, day),
      todayIps: one(`SELECT count(DISTINCT source_ip) AS n FROM visits WHERE ${DAY} = ?`, day),
    };
  }

  private tx<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  private run(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).run(...args);
  }

  private event(id: number, action: string, actor: string, at: string, ip: string, detail: string | null) {
    this.run("INSERT INTO annotation_events (annotation_id, action, actor, at, source_ip, detail) VALUES (?, ?, ?, ?, ?, ?)", id, action, actor, at, ip, detail);
  }

  list(dataset: string | null, status: string | null): Row[] {
    const where = ["deleted_at IS NULL"];
    const args: SQLInputValue[] = [];
    if (dataset) {
      where.push("dataset = ?");
      args.push(dataset);
    }
    if (status) {
      where.push("status = ?");
      args.push(status);
    }
    return this.db
      .prepare(`SELECT ${COLUMNS} FROM annotations WHERE ${where.join(" AND ")} ORDER BY id LIMIT ${LIST_LIMIT}`)
      .all(...args) as unknown as Row[];
  }

  get(id: number): Row | undefined {
    return this.db.prepare(`SELECT ${COLUMNS} FROM annotations WHERE id = ? AND deleted_at IS NULL`).get(id) as unknown as Row | undefined;
  }

  create(a: NewAnnotation, ip: string, userAgent: string | null): Row {
    const now = new Date().toISOString();
    return this.tx(() => {
      const r = this.run(
        `INSERT INTO annotations (dataset, root, node, block, key, source_hash, page, lang, body, author, created_at, updated_at, source_ip, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        a.dataset, a.root, a.node, a.block, a.key, a.sourceHash, a.page, a.lang, a.body, a.author, now, now, ip, userAgent,
      );
      const id = Number(r.lastInsertRowid);
      this.event(id, "create", a.author, now, ip, a.key);
      return this.get(id)!;
    });
  }

  update(id: number, change: { status?: "open" | "resolved"; deleted?: boolean }, actor: string, ip: string): Row | undefined {
    const now = new Date().toISOString();
    return this.tx(() => {
      const cur = this.get(id);
      if (!cur) return undefined;
      if (change.deleted) {
        this.run("UPDATE annotations SET deleted_at = ?, updated_at = ? WHERE id = ?", now, now, id);
        this.event(id, "delete", actor, now, ip, null);
        return cur;
      }
      if (change.status && change.status !== cur.status) {
        this.run("UPDATE annotations SET status = ?, updated_at = ? WHERE id = ?", change.status, now, id);
        this.event(id, change.status === "resolved" ? "resolve" : "reopen", actor, now, ip, null);
      }
      return this.get(id);
    });
  }
}

// --------------------------------------------------------------------------- validation

interface NewAnnotation {
  dataset: string;
  root: string;
  node: string;
  block: number;
  key: string;
  sourceHash: string | null;
  page: number | null;
  lang: string | null;
  body: string;
  author: string;
}

const bad = (message: string) => new HttpError(400, message);

function text(v: unknown, field: string, max: number, multiline: boolean): string {
  if (typeof v !== "string") throw bad(`${field} 必须是文本`);
  let s = v.replace(CONTROL_RE, "").replace(/\r\n?/g, "\n");
  s = multiline ? s.trim() : s.replace(/\s+/g, " ").trim();
  if (!s) throw bad(`${field}不能为空`);
  if ([...s].length > max) throw bad(`${field}不能超过 ${max} 个字符`);
  return s;
}

function parseNew(raw: unknown): NewAnnotation {
  if (!raw || typeof raw !== "object") throw bad("请求体必须是 JSON 对象");
  const o = raw as Record<string, unknown>;
  const key = typeof o.key === "string" ? o.key : "";
  if (!KEY_RE.test(key)) throw bad("条目键格式不正确，应形如 10.4.1#3");
  const dataset = typeof o.dataset === "string" ? o.dataset : "";
  if (!DATASET_RE.test(dataset)) throw bad("数据集标识不正确");
  const [node, blockText] = key.split("#");
  const sourceHash = o.sourceHash == null ? null : String(o.sourceHash);
  if (sourceHash !== null && !HASH_RE.test(sourceHash)) throw bad("原文指纹格式不正确");
  const page = o.page == null ? null : Number(o.page);
  if (page !== null && !(Number.isInteger(page) && page >= 1 && page <= 9999)) throw bad("页码不正确");
  const lang = o.lang == null ? null : String(o.lang);
  if (lang !== null && !["en", "zh", "bi"].includes(lang)) throw bad("语言模式不正确");
  return {
    dataset,
    root: node.split(".")[0],
    node,
    block: Number(blockText),
    key,
    sourceHash,
    page,
    lang,
    body: text(o.body, "批注内容", MAX_TEXT, true),
    author: text(o.author, "昵称", MAX_NAME, false),
  };
}

const SESSION_RE = /^[A-Za-z0-9_-]{8,32}$/;

function parseVisit(raw: unknown): { path: string; session: string } {
  if (!raw || typeof raw !== "object") throw bad("请求体必须是 JSON 对象");
  const o = raw as Record<string, unknown>;
  const pathText = typeof o.path === "string" ? o.path.replace(CONTROL_RE, "").trim() : "";
  if (!pathText.startsWith("/") || /\s/.test(pathText) || [...pathText].length > 240) throw bad("访问地址不正确");
  const session = typeof o.session === "string" ? o.session : "";
  if (!SESSION_RE.test(session)) throw bad("会话标识不正确");
  return { path: pathText, session };
}

function parseUpdate(raw: unknown): { change: { status?: "open" | "resolved"; deleted?: boolean }; actor: string } {
  if (!raw || typeof raw !== "object") throw bad("请求体必须是 JSON 对象");
  const o = raw as Record<string, unknown>;
  const change: { status?: "open" | "resolved"; deleted?: boolean } = {};
  if (o.status !== undefined) {
    if (o.status !== "open" && o.status !== "resolved") throw bad("状态只能是 open 或 resolved");
    change.status = o.status;
  }
  if (o.deleted !== undefined) {
    if (o.deleted !== true) throw bad("deleted 只能为 true");
    change.deleted = true;
  }
  if (change.status === undefined && !change.deleted) throw bad("没有可更新的字段");
  return { change, actor: text(o.actor, "昵称", MAX_NAME, false) };
}

// --------------------------------------------------------------------------- http

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(payload);
}

function readJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return Promise.reject(new HttpError(415, "Content-Type 必须是 application/json"));
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size <= BODY_LIMIT) chunks.push(c);
    });
    req.on("end", () => {
      if (size > BODY_LIMIT) return reject(new HttpError(413, `请求体不能超过 ${BODY_LIMIT / 1024} KB`));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(bad("请求体不是有效的 JSON"));
      }
    });
    req.on("error", reject);
  });
}

class Service {
  private store: Store;
  private kb: KbStats;
  private stats: Stats;
  private limits = new Limits();
  private token: string;
  private trustProxy = process.env.ANNOTATION_TRUST_PROXY === "1";
  private timer: NodeJS.Timeout;
  readonly dbFile: string;
  readonly tokenInfo: { where: string; created: boolean; token: string };

  constructor(opts: AnnotationOptions) {
    this.tokenInfo = loadToken(opts.dataDir);
    this.token = this.tokenInfo.token;
    this.dbFile = process.env.ANNOTATIONS_DB ? path.resolve(process.env.ANNOTATIONS_DB) : path.join(opts.dataDir, "annotations.sqlite");
    this.store = new Store(this.dbFile);
    // viewer/data -> repository root, where the query service runs.
    this.kb = new KbStats(opts.dataDir, path.resolve(opts.dataDir, "../.."));
    this.stats = new Stats(this.store.db, this.kb, path.resolve(opts.dataDir, "../public/data"));
    this.timer = setInterval(() => this.limits.prune(Date.now()), 60_000);
    this.timer.unref();
  }

  close() {
    clearInterval(this.timer);
    this.store.close();
    this.kb.close();
  }

  private ip(req: IncomingMessage): string {
    let ip = req.socket.remoteAddress ?? "unknown";
    if (this.trustProxy) {
      const fwd = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
      if (fwd) ip = fwd;
    }
    return ip.replace(/^::ffff:/, "").slice(0, 64);
  }

  handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      await this.route(req, res);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message }, e.headers);
      console.error("[annotations]", e);
      send(res, 500, { error: "服务器内部错误" });
    }
  };

  /** Page-view counter. Recording is open to every visitor; the IP list requires the shared token. */
  handleVisits = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      await this.routeVisits(req, res);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message }, e.headers);
      console.error("[visits]", e);
      send(res, 500, { error: "服务器内部错误" });
    }
  };

  private async routeVisits(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const now = Date.now();
    const ip = this.ip(req);
    if (!this.limits.allow(`visit:${ip}`, 60, 60_000, now)) throw new HttpError(429, "请求过于频繁，请稍后再试", { "Retry-After": "30" });
    const url = new URL(req.url ?? "/", "http://local");
    const path = url.pathname.replace(/\/$/, "") || "/";
    const method = req.method ?? "GET";

    if (method === "POST" && path === "/") {
      const v = parseVisit(await readJson(req));
      const ua = String(req.headers["user-agent"] ?? "").slice(0, 200) || null;
      this.store.recordVisit(v.path, v.session, ip, ua, new Date().toISOString());
      return send(res, 200, { ok: true });
    }

    if (method === "GET" && path === "/") return send(res, 200, { ...this.store.visitSummary(), kb: this.kb.summary() });

    // Counts for everyone; with a valid annotation token also pages, queries, source IPs and recent activity.
    if (method === "GET" && (path === "/stats" || path === "/live")) {
      let full = false;
      if (req.headers.authorization) {
        if (!tokenOk(req.headers.authorization, this.token)) {
          this.limits.fail(ip, now);
          throw new HttpError(401, "访问令牌无效");
        }
        full = true;
      }
      if (path === "/live") {
        const minutes = Number(url.searchParams.get("minutes") ?? 5);
        if (!(LIVE_WINDOWS as readonly number[]).includes(minutes)) throw new HttpError(400, `minutes 只能取 ${LIVE_WINDOWS.join(" / ")}`);
        return send(res, 200, this.stats.live(minutes, full));
      }
      const days = Number(url.searchParams.get("days") ?? 30);
      if (!(PERIODS as readonly number[]).includes(days)) throw new HttpError(400, `days 只能取 ${PERIODS.join(" / ")}`);
      return send(res, 200, this.stats.build(days, full));
    }

    throw new HttpError(method === "GET" || method === "POST" ? 404 : 405, method === "GET" || method === "POST" ? "接口不存在" : "不支持的请求方法");
  }

  private async route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const now = Date.now();
    const ip = this.ip(req);
    const locked = this.limits.lockedFor(ip, now);
    if (locked > 0) throw new HttpError(429, `令牌错误次数过多，请 ${Math.ceil(locked / 60)} 分钟后再试`, { "Retry-After": String(locked) });
    if (!this.limits.allow(`req:${ip}`, REQ_PER_MIN, 60_000, now)) throw new HttpError(429, "请求过于频繁，请稍后再试", { "Retry-After": "30" });
    if (!tokenOk(req.headers.authorization, this.token)) {
      this.limits.fail(ip, now);
      throw new HttpError(401, "访问令牌无效");
    }

    const url = new URL(req.url ?? "/", "http://local");
    const m = /^\/(\d+)?\/?$/.exec(url.pathname);
    if (!m) throw new HttpError(404, "接口不存在");
    const id = m[1] ? Number(m[1]) : null;
    const method = req.method ?? "GET";

    if (method === "GET" && id === null) {
      const dataset = url.searchParams.get("dataset");
      if (dataset && !DATASET_RE.test(dataset)) throw bad("数据集标识不正确");
      const status = url.searchParams.get("status");
      if (status && status !== "open" && status !== "resolved") throw bad("状态只能是 open 或 resolved");
      return send(res, 200, { annotations: this.store.list(dataset, status).map(toApi) });
    }

    if (method === "POST" && id === null) {
      this.writeGate(ip, now);
      const a = parseNew(await readJson(req));
      const row = this.store.create(a, ip, String(req.headers["user-agent"] ?? "").slice(0, 200) || null);
      return send(res, 201, { annotation: toApi(row) });
    }

    if (method === "PATCH" && id !== null) {
      this.writeGate(ip, now);
      const { change, actor } = parseUpdate(await readJson(req));
      const row = this.store.update(id, change, actor, ip);
      if (!row) throw new HttpError(404, "批注不存在或已删除");
      return send(res, 200, { annotation: toApi(row) });
    }

    throw new HttpError(405, "不支持的请求方法", { Allow: id === null ? "GET, POST" : "PATCH" });
  }

  private writeGate(ip: string, now: number) {
    if (!this.limits.allow(`write:${ip}`, WRITES_PER_MIN, 60_000, now)) throw new HttpError(429, "提交过于频繁，请稍后再试", { "Retry-After": "30" });
  }
}

// --------------------------------------------------------------------------- plugin

type Host = { middlewares: { use: (path: string, fn: (req: IncomingMessage, res: ServerResponse) => void) => void }; httpServer?: { once: (e: string, fn: () => void) => void } | null; config: { logger: { info: (m: string) => void } } };

export function annotations(opts: AnnotationOptions): Plugin {
  const mount = (server: Host) => {
    const svc = new Service(opts);
    server.middlewares.use(MOUNT, (req, res) => void svc.handle(req, res));
    server.middlewares.use(VISITS, (req, res) => void svc.handleVisits(req, res));
    server.httpServer?.once("close", () => svc.close());
    const log = server.config.logger.info;
    log(`  批注：数据库 ${svc.dbFile}`);
    log(`  批注：访问令牌来自 ${svc.tokenInfo.where}`);
    if (svc.tokenInfo.created) log(`  批注：已生成新令牌 ${svc.tokenInfo.token}（请只发给需要批注的人）`);
  };
  return {
    name: "annotations",
    configureServer: (server) => mount(server as unknown as Host),
    configurePreviewServer: (server) => mount(server as unknown as Host),
  };
}
