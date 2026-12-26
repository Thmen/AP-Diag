/**
 * Admin API (viewer/ADMIN_PANEL_DESIGN.md §11), mounted at /api/admin; every route needs an admin token and every
 * change is written to admin_events. Also the two small public routes the reader uses: GET /api/banner (no token)
 * and GET /api/me (any valid token: who am I).
 */

import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { AccessError, actorOf, ROLE_NAMES, type Access, type Principal } from "./access";
import type { AnnotationService } from "./annotations";
import { DB_NAMES, type Backups, type DbName, type RestoreHooks } from "./backup";
import { authorize, bad, handler, HttpError, readJson, send, type Limits } from "./http";
import { kbProcess, restartKb, KB_PORT } from "./kb";
import { LOG_SOURCES, type LogSource, type Ops } from "./ops";
import type { Banner, Upgrades } from "./upgrade";

const BODY_LIMIT = 16 * 1024;
const REQ_PER_MIN = 120;
const MAX_BANNER = 200;

export interface AdminDeps {
  dataDir: string;
  access: Access;
  limits: Limits;
  annotations: AnnotationService;
  backups: Backups;
  restoreHooks: RestoreHooks;
  ops: Ops;
  upgrades: Upgrades;
}

/** The banner if it is due now (start / end window), for the reader. */
export function activeBanner(access: Access): Omit<Banner, "auto"> | null {
  const b = access.getSetting<Banner>("banner");
  if (!b) return null;
  const now = new Date().toISOString();
  if ((b.startsAt && b.startsAt > now) || (b.endsAt && b.endsAt <= now)) return null;
  return { text: b.text, level: b.level, startsAt: b.startsAt, endsAt: b.endsAt };
}

function parseBanner(raw: Record<string, unknown>): Banner | null {
  if (raw.text === null || raw.text === "") return null;
  if (typeof raw.text !== "string") throw bad("公告内容必须是文本");
  const text = raw.text.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  if ([...text].length > MAX_BANNER) throw bad(`公告不能超过 ${MAX_BANNER} 个字符`);
  const when = (v: unknown, field: string) => {
    if (v === undefined || v === null || v === "") return null;
    const t = Date.parse(String(v));
    if (Number.isNaN(t)) throw bad(`${field}不是有效的时间`);
    return new Date(t).toISOString();
  };
  const level = raw.level === "warn" ? "warn" : "info";
  const startsAt = when(raw.startsAt, "开始时间");
  const endsAt = when(raw.endsAt, "结束时间");
  if (startsAt && endsAt && endsAt <= startsAt) throw bad("结束时间必须晚于开始时间");
  return { text, level, startsAt, endsAt };
}

const me = (who: Principal) => ({
  tokenId: who.tokenId,
  role: who.role,
  roleName: ROLE_NAMES[who.role],
  label: who.label,
  holder: who.holder,
  group: who.group,
  shared: !who.holder,
  expiresAt: who.expiresAt,
});

export class Admin {
  private d: AdminDeps;

  constructor(deps: AdminDeps) {
    this.d = deps;
  }

  /** GET /api/banner: open to everyone. */
  handleBanner = handler("banner", async (req, res) => {
    if (req.method !== "GET") throw new HttpError(405, "不支持的请求方法");
    return send(res, 200, { banner: activeBanner(this.d.access) });
  });

  /** GET /api/me: role, group and holder of the presented token. */
  handleMe = handler("me", async (req, res) => {
    if (req.method !== "GET") throw new HttpError(405, "不支持的请求方法");
    const ip = this.d.annotations.ip(req);
    return send(res, 200, me(authorize(req, ip, this.d.access, this.d.limits, "reader")));
  });

  handle = handler("admin", async (req, res) => {
    try {
      await this.route(req, res);
    } catch (e) {
      if (e instanceof AccessError) throw new HttpError(e.status, e.message);
      throw e;
    }
  });

  private async body(req: IncomingMessage): Promise<Record<string, unknown>> {
    const raw = await readJson(req, BODY_LIMIT);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw bad("请求体必须是 JSON 对象");
    return raw as Record<string, unknown>;
  }

  private async route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { access, limits, backups, ops, upgrades } = this.d;
    const ip = this.d.annotations.ip(req);
    if (!limits.allow(`admin:${ip}`, REQ_PER_MIN, 60_000, Date.now())) throw new HttpError(429, "请求过于频繁，请稍后再试", { "Retry-After": "30" });
    const who = authorize(req, ip, access, limits, "admin");
    const actor = actorOf(who, ip);
    const url = new URL(req.url ?? "/", "http://local");
    const parts = url.pathname.split("/").filter(Boolean);
    const method = req.method ?? "GET";
    const id = (i: number) => {
      const n = Number(parts[i]);
      if (!Number.isInteger(n) || n < 1) throw new HttpError(404, "对象不存在");
      return n;
    };
    const is = (m: string, ...p: string[]) => method === m && parts.length === p.length && p.every((x, i) => x === "*" || x === parts[i]);

    // ---- overview, me
    if (is("GET", "overview")) return send(res, 200, await this.overview(who));

    // ---- groups
    if (is("GET", "groups")) return send(res, 200, { groups: access.listGroups(), usage: this.usageByGroup(30) });
    if (is("POST", "groups")) return send(res, 201, { group: access.createGroup(await this.body(req), actor) });
    if (is("PATCH", "groups", "*")) return send(res, 200, { group: access.updateGroup(id(1), await this.body(req), actor) });
    if (is("DELETE", "groups", "*")) {
      access.deleteGroup(id(1), actor);
      return send(res, 200, { ok: true });
    }

    // ---- tokens
    if (is("GET", "tokens")) return send(res, 200, { tokens: access.listTokens(), defaults: { dailyChars: Number(process.env.KB_DAILY_CHARS || 2_000_000), ratePerMin: Number(process.env.KB_RATE_PER_MIN || 240) } });
    if (is("POST", "tokens")) return send(res, 201, access.issue(access.parseIssue(await this.body(req)), actor));
    if (is("PATCH", "tokens", "*")) return send(res, 200, { token: access.update(id(1), await this.body(req), actor) });
    if (is("POST", "tokens", "*", "rotate")) return send(res, 200, access.rotate(id(1), actor));
    if (is("POST", "tokens", "*", "revoke")) return send(res, 200, { token: access.revoke(id(1), actor) });
    if (is("DELETE", "admin-token-file")) {
      const f = path.join(this.d.dataDir, "admin-token.txt");
      if (fs.existsSync(f)) fs.rmSync(f);
      access.log(actor, "token.bootstrap-file.delete", null, f);
      return send(res, 200, { ok: true });
    }

    // ---- banner
    if (is("GET", "banner")) return send(res, 200, { banner: access.getSetting<Banner>("banner"), active: activeBanner(access) });
    if (is("PUT", "banner")) {
      const b = parseBanner(await this.body(req));
      access.setSetting("banner", b);
      access.log(actor, b ? "banner.set" : "banner.clear", null, b?.text ?? null);
      return send(res, 200, { banner: b, active: activeBanner(access) });
    }

    // ---- backups
    if (is("GET", "backups")) return send(res, 200, { backups: backups.list(), schedule: backups.schedule(), lastError: backups.lastError(), dir: backups.dir });
    if (is("POST", "backups")) return send(res, 201, { backup: backups.create("manual", actor) });
    if (is("PUT", "backups", "schedule")) return send(res, 200, { schedule: backups.setSchedule(await this.body(req), actor) });
    if (is("GET", "backups", "*", "download")) {
      access.log(actor, "backup.download", `backup:${parts[1]}`, null);
      return backups.download(parts[1], res);
    }
    if (is("DELETE", "backups", "*")) {
      backups.remove(parts[1], actor);
      return send(res, 200, { ok: true });
    }
    if (is("POST", "backups", "*", "restore")) {
      const b = await this.body(req);
      const dbs = Array.isArray(b.dbs) ? b.dbs.filter((x): x is DbName => DB_NAMES.includes(x as DbName)) : [];
      if (!dbs.length) throw bad(`请选择要恢复的数据库：${DB_NAMES.join(" / ")}`);
      const safety = await backups.restore(parts[1], dbs, this.d.restoreHooks, actor);
      return send(res, 200, { ok: true, safety });
    }

    // ---- ops
    if (is("GET", "status")) return send(res, 200, await ops.status());
    if (is("GET", "logs")) {
      const source = (url.searchParams.get("source") ?? "viewer") as LogSource;
      if (!LOG_SOURCES.includes(source)) throw bad(`日志来源只能是 ${LOG_SOURCES.join(" / ")}`);
      return send(res, 200, ops.logs(source, { lines: Number(url.searchParams.get("lines") ?? 500), q: url.searchParams.get("q") ?? "", filter: url.searchParams.get("filter") ?? "" }));
    }
    if (is("POST", "restart")) {
      const target = url.searchParams.get("target");
      if (target === "kb") {
        if (!kbProcess().managed) throw new HttpError(409, "查询服务不是由本阅读器进程启动的，无法从这里重启");
        access.log(actor, "ops.restart", "kb", null);
        await restartKb();
        return send(res, 200, { ok: true, target });
      }
      if (target === "viewer") return send(res, 202, { ok: true, target, supervisor: ops.restartViewer(actor) });
      throw bad("target 只能是 kb 或 viewer");
    }
    if (is("GET", "locks")) {
      const kb = (await this.kbAdmin(req, "GET", "/kb/admin/locks")) as { busyTokens?: { tokenId: number; label?: string }[] };
      const labels = access.labels();
      for (const b of kb.busyTokens ?? []) b.label = labels.get(b.tokenId)?.label ?? `#${b.tokenId}`;
      return send(res, 200, { viewer: limits.failures(Date.now()), kb });
    }
    if (is("POST", "unlock")) {
      const b = await this.body(req);
      const target = typeof b.ip === "string" ? b.ip.trim().slice(0, 64) : "";
      if (!target) throw bad("请提供要解锁的 IP");
      const viewer = limits.unlock(target);
      const kb = await this.kbAdmin(req, "DELETE", `/kb/admin/locks/${encodeURIComponent(target)}`);
      access.log(actor, "ops.unlock", target, null);
      return send(res, 200, { ok: true, viewer, kb });
    }

    // ---- upgrades
    if (is("GET", "versions")) return send(res, 200, await upgrades.versions());
    if (is("GET", "upgrade")) return send(res, 200, upgrades.status());
    if (is("POST", "upgrade")) return send(res, 202, { job: upgrades.start(await this.body(req), actor) });

    // ---- action log
    if (is("GET", "events")) {
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 100)));
      const before = url.searchParams.get("before") ? Number(url.searchParams.get("before")) : null;
      return send(res, 200, { events: access.events(limit, before) });
    }

    throw new HttpError(404, "接口不存在");
  }

  /** Calls the query service's own admin routes with the caller's admin token (it checks the token itself). */
  private async kbAdmin(req: IncomingMessage, method: string, p: string): Promise<unknown> {
    try {
      const r = await fetch(`http://127.0.0.1:${KB_PORT}${p}`, { method, headers: { Authorization: String(req.headers.authorization ?? "") }, signal: AbortSignal.timeout(3000) });
      return r.ok ? await r.json() : { error: `查询服务返回 ${r.status}` };
    } catch {
      return { error: "查询服务未运行" };
    }
  }

  /** Query-service calls and characters per group over the last `days` days (from kb.sqlite). */
  private usageByGroup(days: number): Record<number, { calls: number; chars: number }> {
    const kb = this.d.annotations.kb;
    const col = kb.tokenColumn();
    const out: Record<number, { calls: number; chars: number }> = {};
    if (col !== "token_id") return out;
    const from = new Date(Date.now() + 8 * 3_600_000 - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const rows = kb.rows<{ token_id: number; calls: number; chars: number }>(
      "SELECT token_id, count(*) AS calls, coalesce(sum(chars), 0) AS chars FROM requests WHERE day >= ? AND token_id IS NOT NULL AND tool NOT LIKE '/%' GROUP BY token_id",
      from,
    ) ?? [];
    const groupOf = new Map(this.d.access.listTokens().map((t) => [t.id, t.groupId]));
    for (const r of rows) {
      const g = groupOf.get(Number(r.token_id));
      if (g === undefined) continue;
      const e = (out[g] ??= { calls: 0, chars: 0 });
      e.calls += Number(r.calls);
      e.chars += Number(r.chars);
    }
    return out;
  }

  private async overview(who: Principal) {
    const { access, annotations, backups, ops, upgrades } = this.d;
    const tokens = access.listTokens();
    const one = (sql: string) => Number((annotations.db.prepare(sql).get() as { n: number }).n);
    const pending: { level: "warn" | "info"; text: string }[] = [];
    if (fs.existsSync(path.join(this.d.dataDir, "admin-token.txt"))) pending.push({ level: "warn", text: "初始管理员口令文件 admin-token.txt 还在服务器上，确认已保存口令后请删除" });
    for (const t of access.expiringSoon(7)) pending.push({ level: "info", text: `口令「${t.label}」（${t.group}）将于 ${t.expiresAt!.slice(0, 10)} 过期` });
    const err = backups.lastError();
    if (err) pending.push({ level: "warn", text: `最近一次备份失败（${err.at.slice(0, 16).replace("T", " ")}）：${err.message}` });
    const up = upgrades.status();
    if (up.state.status === "failed") pending.push({ level: "warn", text: `最近一次升级（${up.job?.target}）失败：${up.state.note || `步骤 ${up.state.step}`}，见“版本”页日志` });
    const last = backups.list()[0] ?? null;
    return {
      me: me(who),
      deploy: ops.info,
      startedAt: ops.startedAt,
      uptimeSec: Math.round(process.uptime()),
      kb: { ...kbProcess(), summary: annotations.kb.summary() },
      tokens: {
        active: tokens.filter((t) => t.state === "active").length,
        byRole: Object.fromEntries((["reader", "annotator", "admin"] as const).map((r) => [r, tokens.filter((t) => t.state === "active" && t.role === r).length])),
        shared: tokens.filter((t) => t.state === "active" && !t.holder).length,
      },
      groups: access.listGroups().length,
      annotations: { open: one("SELECT count(*) AS n FROM annotations WHERE deleted_at IS NULL AND status = 'open'"), total: one("SELECT count(*) AS n FROM annotations WHERE deleted_at IS NULL") },
      lastBackup: last,
      banner: activeBanner(access),
      upgrade: { running: up.running, state: up.state, job: up.job },
      pending,
    };
  }
}
