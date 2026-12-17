/**
 * Annotation API for the viewer, mounted as Vite middleware at /api/annotations (dev and preview).
 *
 * Storage: one SQLite file (node:sqlite, no native dependency)
 *   annotations        one row per annotation, soft-deleted via deleted_at
 *   annotation_events  append-only audit trail (create / resolve / reopen / delete) with actor, token, IP and time
 *   visits             one row per page view (path, session, source IP, time); counts are public, IP detail is admin-only
 * The visit endpoints also report query-service (MCP / REST) calls, read-only from its audit log (kbStats.ts);
 * GET /api/visits/stats and /api/visits/live build the stats page (stats.ts).
 *
 * Access (tokens from access.ts, roles in viewer/ADMIN_PANEL_DESIGN.md §4.2): reading annotations needs a reader
 * token, writing an annotator token; the stats detail needs an admin token. A personal token signs as its holder;
 * a token shared by a group signs as "nickname（group）" with the nickname the browser sends. The server records the
 * source IP, user agent and token of each write; the API never returns them.
 *
 * Abuse limits (per client IP, in memory): 240 requests/min, 20 writes/min, and a 10 minute lock
 * after 8 failed token checks within 10 minutes. Request bodies are capped at 8 KB.
 *
 * Environment: ANNOTATIONS_DB (database file), ANNOTATION_TRUST_PROXY=1
 * (take the client IP from X-Forwarded-For; only behind a proxy you control).
 */

import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Access, Principal } from "./access";
import { authorize, bad, clientIp, handler, HttpError, readJson, send, type Limits } from "./http";
import { KbStats } from "./kbStats";
import { LIVE_SCALES, PERIODS, Stats, type LiveScale } from "./stats";

export interface AnnotationOptions {
  /** Directory for the database (git-ignored). */
  dataDir: string;
  access: Access;
  limits: Limits;
}

const BODY_LIMIT = 8 * 1024;
const MAX_TEXT = 2000;
const MAX_NAME = 32;
const LIST_LIMIT = 5000;
const REQ_PER_MIN = 240;
const WRITES_PER_MIN = 20;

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
`;
const SCHEMA_VERSION = 3;

/** Bucket a stored UTC timestamp into a calendar day in China (UTC+8), where this viewer is used. */
const DAY = "date(replace(substr(at, 1, 19), 'T', ' '), '+8 hours')";
const KEEP_DAYS = 180;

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
    // v3: which token wrote each annotation / event (NULL for rows from the shared-token days)
    for (const table of ["annotations", "annotation_events"]) {
      const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      if (!cols.some((c) => c.name === "token_id")) this.db.exec(`ALTER TABLE ${table} ADD COLUMN token_id INTEGER`);
    }
    this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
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

  private event(id: number, action: string, actor: string, tokenId: number, at: string, ip: string, detail: string | null) {
    this.run(
      "INSERT INTO annotation_events (annotation_id, action, actor, token_id, at, source_ip, detail) VALUES (?, ?, ?, ?, ?, ?, ?)",
      id, action, actor, tokenId, at, ip, detail,
    );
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

  create(a: NewAnnotation, tokenId: number, ip: string, userAgent: string | null): Row {
    const now = new Date().toISOString();
    return this.tx(() => {
      const r = this.run(
        `INSERT INTO annotations (dataset, root, node, block, key, source_hash, page, lang, body, author, token_id, created_at, updated_at, source_ip, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        a.dataset, a.root, a.node, a.block, a.key, a.sourceHash, a.page, a.lang, a.body, a.author, tokenId, now, now, ip, userAgent,
      );
      const id = Number(r.lastInsertRowid);
      this.event(id, "create", a.author, tokenId, now, ip, a.key);
      return this.get(id)!;
    });
  }

  update(id: number, change: { status?: "open" | "resolved"; deleted?: boolean }, actor: string, tokenId: number, ip: string): Row | undefined {
    const now = new Date().toISOString();
    return this.tx(() => {
      const cur = this.get(id);
      if (!cur) return undefined;
      if (change.deleted) {
        this.run("UPDATE annotations SET deleted_at = ?, updated_at = ? WHERE id = ?", now, now, id);
        this.event(id, "delete", actor, tokenId, now, ip, null);
        return cur;
      }
      if (change.status && change.status !== cur.status) {
        this.run("UPDATE annotations SET status = ?, updated_at = ? WHERE id = ?", change.status, now, id);
        this.event(id, change.status === "resolved" ? "resolve" : "reopen", actor, tokenId, now, ip, null);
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

/** A personal token signs as its holder; a shared one as "nickname（group）" with the nickname the client sends. */
function signer(who: Principal, nick: unknown): string {
  if (who.holder) return who.holder;
  if (nick === undefined || nick === null || nick === "") throw bad("这是群组共用口令，请先填写昵称");
  return `${text(nick, "昵称", MAX_NAME, false)}（${who.group}）`;
}

function text(v: unknown, field: string, max: number, multiline: boolean): string {
  if (typeof v !== "string") throw bad(`${field} 必须是文本`);
  let s = v.replace(CONTROL_RE, "").replace(/\r\n?/g, "\n");
  s = multiline ? s.trim() : s.replace(/\s+/g, " ").trim();
  if (!s) throw bad(`${field}不能为空`);
  if ([...s].length > max) throw bad(`${field}不能超过 ${max} 个字符`);
  return s;
}

function parseNew(raw: unknown, who: Principal): NewAnnotation {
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
    author: signer(who, o.author),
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

function parseUpdate(raw: unknown, who: Principal): { change: { status?: "open" | "resolved"; deleted?: boolean }; actor: string } {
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
  return { change, actor: signer(who, o.actor) };
}

// --------------------------------------------------------------------------- http

export class AnnotationService {
  private store: Store;
  readonly kb: KbStats;
  private stats: Stats;
  private access: Access;
  private limits: Limits;
  private trustProxy = process.env.ANNOTATION_TRUST_PROXY === "1";
  private timer: NodeJS.Timeout;
  private dataRoot: string;
  readonly dbFile: string;

  constructor(opts: AnnotationOptions) {
    this.access = opts.access;
    this.limits = opts.limits;
    this.dbFile = process.env.ANNOTATIONS_DB ? path.resolve(process.env.ANNOTATIONS_DB) : path.join(opts.dataDir, "annotations.sqlite");
    this.store = new Store(this.dbFile);
    // viewer/data -> repository root, where the query service runs.
    this.kb = new KbStats(opts.dataDir, path.resolve(opts.dataDir, "../.."));
    this.dataRoot = path.resolve(opts.dataDir, "../public/data");
    this.stats = new Stats(this.store.db, this.kb, this.dataRoot, this.access);
    this.timer = setInterval(() => this.limits.prune(Date.now()), 60_000);
    this.timer.unref();
  }

  close() {
    clearInterval(this.timer);
    this.store.close();
    this.kb.close();
  }

  /** Closes the database before a restore replaces the file (backup.ts) and opens it again afterwards. */
  suspend(): () => void {
    this.store.close();
    this.kb.close();
    return () => {
      this.store = new Store(this.dbFile);
      this.stats = new Stats(this.store.db, this.kb, this.dataRoot, this.access);
    };
  }

  /** Read-only handle on the annotation database, for backups and the overview. */
  get db(): DatabaseSync {
    return this.store.db;
  }

  ip(req: IncomingMessage): string {
    return clientIp(req, this.trustProxy);
  }

  handle = handler("annotations", (req, res) => this.route(req, res));

  /** Page-view counter. Recording is open to every visitor; the detail (pages, IPs, queries) needs an admin token. */
  handleVisits = handler("visits", (req, res) => this.routeVisits(req, res));

  private async routeVisits(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const now = Date.now();
    const ip = this.ip(req);
    if (!this.limits.allow(`visit:${ip}`, 60, 60_000, now)) throw new HttpError(429, "请求过于频繁，请稍后再试", { "Retry-After": "30" });
    const url = new URL(req.url ?? "/", "http://local");
    const path = url.pathname.replace(/\/$/, "") || "/";
    const method = req.method ?? "GET";

    if (method === "POST" && path === "/") {
      const v = parseVisit(await readJson(req, BODY_LIMIT));
      const ua = String(req.headers["user-agent"] ?? "").slice(0, 200) || null;
      this.store.recordVisit(v.path, v.session, ip, ua, new Date().toISOString());
      return send(res, 200, { ok: true });
    }

    if (method === "GET" && path === "/") return send(res, 200, { ...this.store.visitSummary(), kb: this.kb.summary() });

    // Counts for everyone; with an admin token also pages, queries, tokens, source IPs and recent activity.
    if (method === "GET" && (path === "/stats" || path === "/live")) {
      const full = !!req.headers.authorization && !!authorize(req, ip, this.access, this.limits, "admin");
      if (path === "/live") {
        const scale = (url.searchParams.get("scale") ?? "hour") as LiveScale;
        if (!LIVE_SCALES.includes(scale)) throw new HttpError(400, `scale 只能取 ${LIVE_SCALES.join(" / ")}`);
        return send(res, 200, this.stats.live(scale, full));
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
    if (!this.limits.allow(`req:${ip}`, REQ_PER_MIN, 60_000, now)) throw new HttpError(429, "请求过于频繁，请稍后再试", { "Retry-After": "30" });
    const method = req.method ?? "GET";
    const who = authorize(req, ip, this.access, this.limits, method === "GET" ? "reader" : "annotator");

    const url = new URL(req.url ?? "/", "http://local");
    const m = /^\/(\d+)?\/?$/.exec(url.pathname);
    if (!m) throw new HttpError(404, "接口不存在");
    const id = m[1] ? Number(m[1]) : null;

    if (method === "GET" && id === null) {
      const dataset = url.searchParams.get("dataset");
      if (dataset && !DATASET_RE.test(dataset)) throw bad("数据集标识不正确");
      const status = url.searchParams.get("status");
      if (status && status !== "open" && status !== "resolved") throw bad("状态只能是 open 或 resolved");
      return send(res, 200, { annotations: this.store.list(dataset, status).map(toApi) });
    }

    if (method === "POST" && id === null) {
      this.writeGate(ip, now);
      const a = parseNew(await readJson(req, BODY_LIMIT), who);
      const row = this.store.create(a, who.tokenId, ip, String(req.headers["user-agent"] ?? "").slice(0, 200) || null);
      return send(res, 201, { annotation: toApi(row) });
    }

    if (method === "PATCH" && id !== null) {
      this.writeGate(ip, now);
      const { change, actor } = parseUpdate(await readJson(req, BODY_LIMIT), who);
      const row = this.store.update(id, change, actor, who.tokenId, ip);
      if (!row) throw new HttpError(404, "批注不存在或已删除");
      return send(res, 200, { annotation: toApi(row) });
    }

    throw new HttpError(405, "不支持的请求方法", { Allow: id === null ? "GET, POST" : "PATCH" });
  }

  private writeGate(ip: string, now: number) {
    if (!this.limits.allow(`write:${ip}`, WRITES_PER_MIN, 60_000, now)) throw new HttpError(429, "提交过于频繁，请稍后再试", { "Retry-After": "30" });
  }
}
