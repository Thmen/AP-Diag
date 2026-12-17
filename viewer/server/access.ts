/**
 * Access tokens for the viewer (viewer/ADMIN_PANEL_DESIGN.md §4), in <dataDir>/access.sqlite:
 *   groups        named sets of tokens (soft-deleted)
 *   tokens        personal (holder set) or shared by a group (holder empty); only the sha256 is stored
 *   settings      key → JSON (the banner, backup schedule)
 *   admin_events  who did what in the admin panel
 *
 * Node is the only writer. The query service (scripts/iso_kb/security.py) opens the file read-only and checks tokens
 * itself, so the `tokens` / `groups` columns it reads and the hash (sha256 hex of the token) are shared with it:
 * change SCHEMA_VERSION on both sides together.
 *
 * Only node: builtins are imported and only erasable TypeScript is used, so `start.sh admin-token` can run this file
 * directly with `node --experimental-strip-types` (see the CLI at the bottom).
 */

import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export const ROLES = ["reader", "annotator", "admin"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_NAMES: Record<Role, string> = { reader: "读者", annotator: "批注者", admin: "管理员" };
const RANK: Record<Role, number> = { reader: 1, annotator: 2, admin: 3 };
export const atLeast = (role: Role, need: Role): boolean => RANK[role] >= RANK[need];

export const SCHEMA_VERSION = 1;
const CACHE_MS = 30_000;
const TOUCH_MS = 60_000;
const MAX_LABEL = 40;
const MAX_NOTE = 200;
const EVENT_KEEP_DAYS = 180;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS groups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL UNIQUE,
  note        TEXT,
  created_at  TEXT    NOT NULL,
  deleted_at  TEXT
);
CREATE TABLE IF NOT EXISTS tokens (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id      INTEGER NOT NULL REFERENCES groups (id),
  holder        TEXT,                                  -- personal token: holder's name; NULL: shared by the group
  role          TEXT    NOT NULL CHECK (role IN ('reader', 'annotator', 'admin')),
  label         TEXT    NOT NULL,
  prefix        TEXT    NOT NULL,                      -- first characters, to recognise a token; not enough to use it
  hash          TEXT    NOT NULL UNIQUE,               -- sha256 hex of the token
  daily_chars   INTEGER,                               -- query-service quota per China day; NULL = role default
  rate_per_min  INTEGER,                               -- query-service requests per minute; NULL = role default
  expires_at    TEXT,                                  -- UTC ISO 8601; NULL = never
  disabled_at   TEXT,                                  -- revoked (final)
  created_at    TEXT    NOT NULL,
  created_by    INTEGER REFERENCES tokens (id),
  last_used_at  TEXT,
  last_used_ip  TEXT
);
CREATE INDEX IF NOT EXISTS ix_tokens_group ON tokens (group_id);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          TEXT    NOT NULL,
  actor       INTEGER,                                 -- token id; NULL for the server itself (CLI, schedule)
  actor_label TEXT    NOT NULL,
  action      TEXT    NOT NULL,
  target      TEXT,
  detail      TEXT,
  source_ip   TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_admin_events_at ON admin_events (at);
`;

export interface Principal {
  tokenId: number;
  role: Role;
  label: string;
  holder: string | null;
  groupId: number;
  group: string;
  expiresAt: string | null;
}

export interface GroupInfo {
  id: number;
  name: string;
  note: string | null;
  createdAt: string;
  tokens: number;
  activeTokens: number;
}

export interface TokenInfo {
  id: number;
  groupId: number;
  group: string;
  holder: string | null;
  role: Role;
  label: string;
  prefix: string;
  dailyChars: number | null;
  ratePerMin: number | null;
  expiresAt: string | null;
  disabledAt: string | null;
  createdAt: string;
  createdBy: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  state: "active" | "expired" | "revoked";
}

export interface IssueInput {
  groupId: number;
  role: Role;
  label: string;
  holder: string | null;
  expiresAt: string | null;
  dailyChars: number | null;
  ratePerMin: number | null;
}

export interface Actor {
  tokenId: number | null;
  label: string;
  ip: string;
}

export const SERVER_ACTOR: Actor = { tokenId: null, label: "服务器", ip: "local" };

/** Thrown for requests the store refuses (bad input, would lock out every admin, …); the API maps it to 400 / 404 / 409. */
export class AccessError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");
export const newSecret = (): string => "ivw_" + randomBytes(24).toString("base64url");
const nowIso = (): string => new Date().toISOString();

function clean(v: unknown, field: string, max: number, required: boolean): string | null {
  if (v === undefined || v === null || v === "") {
    if (required) throw new AccessError(400, `${field}不能为空`);
    return null;
  }
  if (typeof v !== "string") throw new AccessError(400, `${field}必须是文本`);
  const s = v.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
  if (!s) {
    if (required) throw new AccessError(400, `${field}不能为空`);
    return null;
  }
  if ([...s].length > max) throw new AccessError(400, `${field}不能超过 ${max} 个字符`);
  return s;
}

function positiveOrNull(v: unknown, field: string, max: number): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new AccessError(400, `${field}必须是 1 到 ${max} 之间的整数，或留空用默认值`);
  return n;
}

function isoOrNull(v: unknown, field: string): string | null {
  if (v === undefined || v === null || v === "") return null;
  const t = Date.parse(String(v));
  if (Number.isNaN(t)) throw new AccessError(400, `${field}不是有效的时间`);
  return new Date(t).toISOString();
}

function role(v: unknown): Role {
  if (!ROLES.includes(v as Role)) throw new AccessError(400, `角色只能是 ${ROLES.join(" / ")}`);
  return v as Role;
}

interface TokenRow {
  id: number;
  group_id: number;
  group_name: string;
  holder: string | null;
  role: Role;
  label: string;
  prefix: string;
  daily_chars: number | null;
  rate_per_min: number | null;
  expires_at: string | null;
  disabled_at: string | null;
  created_at: string;
  created_by_label: string | null;
  last_used_at: string | null;
  last_used_ip: string | null;
}

const TOKEN_SELECT = `
  SELECT t.id, t.group_id, g.name AS group_name, t.holder, t.role, t.label, t.prefix, t.daily_chars, t.rate_per_min,
         t.expires_at, t.disabled_at, t.created_at, c.label AS created_by_label, t.last_used_at, t.last_used_ip
    FROM tokens t JOIN groups g ON g.id = t.group_id LEFT JOIN tokens c ON c.id = t.created_by`;

function tokenInfo(r: TokenRow, now: string): TokenInfo {
  return {
    id: Number(r.id),
    groupId: Number(r.group_id),
    group: r.group_name,
    holder: r.holder,
    role: r.role,
    label: r.label,
    prefix: r.prefix,
    dailyChars: r.daily_chars === null ? null : Number(r.daily_chars),
    ratePerMin: r.rate_per_min === null ? null : Number(r.rate_per_min),
    expiresAt: r.expires_at,
    disabledAt: r.disabled_at,
    createdAt: r.created_at,
    createdBy: r.created_by_label,
    lastUsedAt: r.last_used_at,
    lastUsedIp: r.last_used_ip,
    state: r.disabled_at ? "revoked" : r.expires_at && r.expires_at <= now ? "expired" : "active",
  };
}

export class Access {
  readonly file: string;
  private db: DatabaseSync;
  private cache = new Map<string, { who: Principal | null; until: number }>();
  private touched = new Map<number, number>();

  constructor(dataDir: string) {
    this.file = process.env.VIEWER_ACCESS_DB ? path.resolve(process.env.VIEWER_ACCESS_DB) : path.join(dataDir, "access.sqlite");
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.db = new DatabaseSync(this.file);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;");
    this.db.exec(SCHEMA);
    this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    const cut = new Date(Date.now() - EVENT_KEEP_DAYS * 86_400_000).toISOString();
    this.db.prepare("DELETE FROM admin_events WHERE at < ?").run(cut);
  }

  close(): void {
    this.db.close();
  }

  /** Closes the database before a restore replaces the file (backup.ts); the returned function opens it again. */
  suspend(): () => void {
    this.db.close();
    return () => {
      this.db = new DatabaseSync(this.file);
      this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;");
      this.db.exec(SCHEMA);
      this.invalidate();
    };
  }

  private run(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).run(...args);
  }

  private one<T>(sql: string, ...args: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...args) as unknown as T | undefined;
  }

  private all<T>(sql: string, ...args: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...args) as unknown as T[];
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

  /** Drops cached verifications, after a revoke / rotate / role change. */
  invalidate(): void {
    this.cache.clear();
  }

  // ------------------------------------------------------------------ verification

  /** The principal for a token, or null when it is unknown, revoked or expired. Successful checks are cached 30 s. */
  verify(token: string, ip: string): Principal | null {
    if (token.length < 8 || token.length > 200) return null;
    const hash = hashToken(token);
    const now = Date.now();
    const hit = this.cache.get(hash);
    let who: Principal | null;
    if (hit && hit.until > now && (!hit.who?.expiresAt || hit.who.expiresAt > new Date(now).toISOString())) who = hit.who;
    else {
      const r = this.one<TokenRow>(`${TOKEN_SELECT} WHERE t.hash = ?`, hash);
      const iso = new Date(now).toISOString();
      who =
        r && !r.disabled_at && !(r.expires_at && r.expires_at <= iso)
          ? { tokenId: Number(r.id), role: r.role, label: r.label, holder: r.holder, groupId: Number(r.group_id), group: r.group_name, expiresAt: r.expires_at }
          : null;
      if (who) this.cache.set(hash, { who, until: now + CACHE_MS });
      else this.cache.delete(hash);
    }
    if (who && now - (this.touched.get(who.tokenId) ?? 0) > TOUCH_MS) {
      this.touched.set(who.tokenId, now);
      this.run("UPDATE tokens SET last_used_at = ?, last_used_ip = ? WHERE id = ?", new Date(now).toISOString(), ip, who.tokenId);
    }
    return who;
  }

  // ------------------------------------------------------------------ groups

  listGroups(): GroupInfo[] {
    const now = nowIso();
    return this.all<{ id: number; name: string; note: string | null; created_at: string; tokens: number; active: number }>(
      `SELECT g.id, g.name, g.note, g.created_at, count(t.id) AS tokens,
              sum(CASE WHEN t.id IS NOT NULL AND t.disabled_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > ?) THEN 1 ELSE 0 END) AS active
         FROM groups g LEFT JOIN tokens t ON t.group_id = g.id
        WHERE g.deleted_at IS NULL GROUP BY g.id ORDER BY g.name`,
      now,
    ).map((g) => ({ id: Number(g.id), name: g.name, note: g.note, createdAt: g.created_at, tokens: Number(g.tokens), activeTokens: Number(g.active ?? 0) }));
  }

  private group(id: number): { id: number; name: string } {
    const g = this.one<{ id: number; name: string }>("SELECT id, name FROM groups WHERE id = ? AND deleted_at IS NULL", id);
    if (!g) throw new AccessError(404, "群组不存在");
    return g;
  }

  private nameFree(name: string, except: number | null): void {
    const taken = this.one<{ id: number }>("SELECT id FROM groups WHERE name = ? AND deleted_at IS NULL", name);
    if (taken && Number(taken.id) !== except) throw new AccessError(409, `已有同名群组「${name}」`);
  }

  createGroup(raw: { name?: unknown; note?: unknown }, actor: Actor): GroupInfo {
    const name = clean(raw.name, "群组名", MAX_LABEL, true)!;
    const note = clean(raw.note, "备注", MAX_NOTE, false);
    this.nameFree(name, null);
    const id = Number(this.run("INSERT INTO groups (name, note, created_at) VALUES (?, ?, ?)", name, note, nowIso()).lastInsertRowid);
    this.log(actor, "group.create", `group:${id}`, name);
    return this.listGroups().find((g) => g.id === id)!;
  }

  updateGroup(id: number, raw: { name?: unknown; note?: unknown }, actor: Actor): GroupInfo {
    const g = this.group(id);
    const name = raw.name === undefined ? g.name : clean(raw.name, "群组名", MAX_LABEL, true)!;
    if (name !== g.name) this.nameFree(name, id);
    if (raw.name !== undefined) this.run("UPDATE groups SET name = ? WHERE id = ?", name, id);
    if (raw.note !== undefined) this.run("UPDATE groups SET note = ? WHERE id = ?", clean(raw.note, "备注", MAX_NOTE, false), id);
    this.invalidate();
    this.log(actor, "group.update", `group:${id}`, name === g.name ? name : `${g.name} → ${name}`);
    return this.listGroups().find((x) => x.id === id)!;
  }

  /** Only a group without usable tokens can go; revoked and expired tokens keep pointing at it for the record. */
  deleteGroup(id: number, actor: Actor): void {
    const g = this.group(id);
    const active = this.listGroups().find((x) => x.id === id)!.activeTokens;
    if (active > 0) throw new AccessError(409, `群组「${g.name}」还有 ${active} 个有效口令，先吊销它们`);
    this.run("UPDATE groups SET deleted_at = ?, name = ? WHERE id = ?", nowIso(), `${g.name}（已删除 #${id}）`, id);
    this.log(actor, "group.delete", `group:${id}`, g.name);
  }

  // ------------------------------------------------------------------ tokens

  listTokens(): TokenInfo[] {
    const now = nowIso();
    return this.all<TokenRow>(`${TOKEN_SELECT} ORDER BY g.name, t.disabled_at IS NOT NULL, t.label, t.id`).map((r) => tokenInfo(r, now));
  }

  token(id: number): TokenInfo {
    const r = this.one<TokenRow>(`${TOKEN_SELECT} WHERE t.id = ?`, id);
    if (!r) throw new AccessError(404, "口令不存在");
    return tokenInfo(r, nowIso());
  }

  /** Token ids → label / group / role, for the stats page and audit views. */
  labels(): Map<number, { label: string; group: string; role: Role; holder: string | null; dailyChars: number | null }> {
    const m = new Map<number, { label: string; group: string; role: Role; holder: string | null; dailyChars: number | null }>();
    for (const t of this.listTokens()) m.set(t.id, { label: t.label, group: t.group, role: t.role, holder: t.holder, dailyChars: t.dailyChars });
    return m;
  }

  parseIssue(raw: Record<string, unknown>): IssueInput {
    const holder = clean(raw.holder, "持有人", MAX_LABEL, false);
    return {
      groupId: Number(raw.groupId),
      role: role(raw.role),
      holder,
      label: clean(raw.label, "名称", MAX_LABEL, false) ?? holder ?? "",
      expiresAt: isoOrNull(raw.expiresAt, "过期时间"),
      dailyChars: positiveOrNull(raw.dailyChars, "每日字符配额", 1_000_000_000),
      ratePerMin: positiveOrNull(raw.ratePerMin, "每分钟请求数", 100_000),
    };
  }

  /** Creates a token and returns its secret, which is never stored and cannot be shown again. */
  issue(input: IssueInput, actor: Actor): { secret: string; token: TokenInfo } {
    const g = this.group(input.groupId);
    const label = input.label || `${g.name}共用`;
    if (input.expiresAt && input.expiresAt <= nowIso()) throw new AccessError(400, "过期时间必须晚于现在");
    const secret = newSecret();
    const id = Number(
      this.run(
        `INSERT INTO tokens (group_id, holder, role, label, prefix, hash, daily_chars, rate_per_min, expires_at, created_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        g.id, input.holder, input.role, label, secret.slice(0, 8), hashToken(secret), input.dailyChars, input.ratePerMin, input.expiresAt, nowIso(), actor.tokenId,
      ).lastInsertRowid,
    );
    this.log(actor, "token.issue", `token:${id}`, `${label}（${g.name}，${ROLE_NAMES[input.role]}${input.holder ? "，个人" : "，共用"}）`);
    return { secret, token: this.token(id) };
  }

  private activeAdmins(except: number | null): number {
    const n = this.one<{ n: number }>(
      "SELECT count(*) AS n FROM tokens WHERE role = 'admin' AND disabled_at IS NULL AND (expires_at IS NULL OR expires_at > ?) AND id IS NOT ?",
      nowIso(),
      except,
    );
    return Number(n?.n ?? 0);
  }

  private keepAnAdmin(id: number, what: string): void {
    const t = this.token(id);
    if (t.role === "admin" && t.state === "active" && this.activeAdmins(id) === 0) throw new AccessError(409, `这是最后一个有效的管理员口令，不能${what}；先签发另一个管理员口令`);
  }

  update(id: number, raw: Record<string, unknown>, actor: Actor): TokenInfo {
    return this.tx(() => this.updateIn(id, raw, actor));
  }

  private updateIn(id: number, raw: Record<string, unknown>, actor: Actor): TokenInfo {
    const t = this.token(id);
    if (t.state === "revoked") throw new AccessError(409, "口令已吊销，不能修改");
    const changes: string[] = [];
    const set = (col: string, v: SQLInputValue, note: string) => {
      this.run(`UPDATE tokens SET ${col} = ? WHERE id = ?`, v, id);
      changes.push(note);
    };
    if (raw.label !== undefined) set("label", clean(raw.label, "名称", MAX_LABEL, true)!, "名称");
    if (raw.holder !== undefined) set("holder", clean(raw.holder, "持有人", MAX_LABEL, false), "持有人");
    if (raw.groupId !== undefined) set("group_id", this.group(Number(raw.groupId)).id, "群组");
    if (raw.role !== undefined && raw.role !== t.role) {
      if (t.role === "admin") this.keepAnAdmin(id, "降级");
      set("role", role(raw.role), `角色 ${ROLE_NAMES[t.role]} → ${ROLE_NAMES[raw.role as Role]}`);
    }
    if (raw.expiresAt !== undefined) {
      const e = isoOrNull(raw.expiresAt, "过期时间");
      if (e && e <= nowIso()) this.keepAnAdmin(id, "设为已过期");
      set("expires_at", e, "过期时间");
    }
    if (raw.dailyChars !== undefined) set("daily_chars", positiveOrNull(raw.dailyChars, "每日字符配额", 1_000_000_000), "每日配额");
    if (raw.ratePerMin !== undefined) set("rate_per_min", positiveOrNull(raw.ratePerMin, "每分钟请求数", 100_000), "每分钟请求数");
    this.invalidate();
    if (changes.length) this.log(actor, "token.update", `token:${id}`, `${t.label}：${changes.join("、")}`);
    return this.token(id);
  }

  /** New secret for the same token; the old one stops working at once. */
  rotate(id: number, actor: Actor): { secret: string; token: TokenInfo } {
    const t = this.token(id);
    if (t.state === "revoked") throw new AccessError(409, "口令已吊销，不能轮换；请重新签发");
    const secret = newSecret();
    this.run("UPDATE tokens SET hash = ?, prefix = ? WHERE id = ?", hashToken(secret), secret.slice(0, 8), id);
    this.invalidate();
    this.log(actor, "token.rotate", `token:${id}`, t.label);
    return { secret, token: this.token(id) };
  }

  revoke(id: number, actor: Actor): TokenInfo {
    const t = this.token(id);
    if (t.state === "revoked") return t;
    this.keepAnAdmin(id, "吊销");
    this.run("UPDATE tokens SET disabled_at = ? WHERE id = ?", nowIso(), id);
    this.invalidate();
    this.log(actor, "token.revoke", `token:${id}`, t.label);
    return this.token(id);
  }

  /** Tokens that expire within `days` (overview). */
  expiringSoon(days: number): TokenInfo[] {
    const now = nowIso();
    const until = new Date(Date.now() + days * 86_400_000).toISOString();
    return this.listTokens().filter((t) => t.state === "active" && t.expiresAt && t.expiresAt > now && t.expiresAt <= until);
  }

  // ------------------------------------------------------------------ first admin, legacy tokens

  /**
   * When no usable admin token exists, creates the group 管理员 and a token in it, and writes the secret to
   * <dataDir>/admin-token.txt (mode 600). `force` issues one even if admins exist (CLI recovery).
   */
  bootstrapAdmin(dataDir: string, force = false, actor: Actor = SERVER_ACTOR): { file: string; created: boolean } {
    const file = path.join(dataDir, "admin-token.txt");
    if (!force && this.activeAdmins(null) > 0) return { file, created: false };
    return this.tx(() => {
      let g = this.one<{ id: number }>("SELECT id FROM groups WHERE name = '管理员' AND deleted_at IS NULL");
      if (!g) g = { id: Number(this.run("INSERT INTO groups (name, note, created_at) VALUES ('管理员', '首次启动时自动创建', ?)", nowIso()).lastInsertRowid) };
      const { secret } = this.issue({ groupId: Number(g.id), role: "admin", label: force ? "找回的管理员口令" : "初始管理员", holder: null, expiresAt: null, dailyChars: null, ratePerMin: null }, actor);
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(file, secret + "\n", { mode: 0o600 });
      return { file, created: true };
    });
  }

  /** The shared tokens from before the admin panel stop working: rename their files and report what was found. */
  static retireLegacy(dataDir: string): string[] {
    const notes: string[] = [];
    for (const name of ["annotation-token.txt", "kb-token.txt"]) {
      const f = path.join(dataDir, name);
      if (fs.existsSync(f)) {
        fs.renameSync(f, `${f}.retired`);
        notes.push(`旧共享令牌 ${name} 已停用（改名为 ${name}.retired）`);
      }
    }
    for (const env of ["ANNOTATION_TOKEN", "KB_TOKEN"]) if (process.env[env]) notes.push(`环境变量 ${env} 已不再生效，可以删除`);
    return notes;
  }

  // ------------------------------------------------------------------ settings, events

  getSetting<T>(key: string): T | null {
    const r = this.one<{ value: string }>("SELECT value FROM settings WHERE key = ?", key);
    return r ? (JSON.parse(r.value) as T) : null;
  }

  setSetting(key: string, value: unknown): void {
    if (value === null) this.run("DELETE FROM settings WHERE key = ?", key);
    else this.run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, JSON.stringify(value));
  }

  log(actor: Actor, action: string, target: string | null, detail: string | null): void {
    this.run(
      "INSERT INTO admin_events (at, actor, actor_label, action, target, detail, source_ip) VALUES (?, ?, ?, ?, ?, ?, ?)",
      nowIso(), actor.tokenId, actor.label, action, target, detail, actor.ip,
    );
  }

  /** Raw admin events after `at`, to carry the action log across a restore of this database. */
  eventsSince(at: string): Record<string, SQLInputValue>[] {
    return this.all<Record<string, SQLInputValue>>("SELECT at, actor, actor_label, action, target, detail, source_ip FROM admin_events WHERE at > ? ORDER BY id", at);
  }

  importEvents(rows: Record<string, SQLInputValue>[]): void {
    const ins = this.db.prepare("INSERT INTO admin_events (at, actor, actor_label, action, target, detail, source_ip) VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (const r of rows) ins.run(r.at, r.actor, r.actor_label, r.action, r.target, r.detail, r.source_ip);
  }

  events(limit: number, before: number | null): { id: number; at: string; actor: string; action: string; target: string | null; detail: string | null; ip: string }[] {
    return this.all<{ id: number; at: string; actor_label: string; action: string; target: string | null; detail: string | null; source_ip: string }>(
      `SELECT id, at, actor_label, action, target, detail, source_ip FROM admin_events ${before ? "WHERE id < ?" : ""} ORDER BY id DESC LIMIT ?`,
      ...(before ? [before, limit] : [limit]),
    ).map((e) => ({ id: Number(e.id), at: e.at, actor: e.actor_label, action: e.action, target: e.target, detail: e.detail, ip: e.source_ip }));
  }
}

export const actorOf = (who: Principal, ip: string): Actor => ({ tokenId: who.tokenId, label: who.holder ?? `${who.label}（${who.group}）`, ip });

// ------------------------------------------------------------------ CLI: start.sh admin-token

if (process.argv[1] && /access\.ts$/.test(process.argv[1]) && process.argv[2] === "admin-token") {
  const dataDir = path.resolve(process.argv[3] ?? path.join(path.dirname(process.argv[1]), "../data"));
  const access = new Access(dataDir);
  const r = access.bootstrapAdmin(dataDir, true, { tokenId: null, label: "服务器命令行", ip: "local" });
  access.close();
  console.log(`已签发新的管理员口令，写在 ${r.file}（只有本账号可读）。用它登录管理面板后，在面板里删除这个文件。`);
}
