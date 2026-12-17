/**
 * Database snapshots for the admin panel (viewer/ADMIN_PANEL_DESIGN.md §8).
 *
 * Each backup is a directory <dataDir>/backups/<YYYYMMDD-HHMMSS>-<reason>/ holding `VACUUM INTO` copies of
 * annotations.sqlite, access.sqlite and kb.sqlite (whichever exist) plus meta.json. VACUUM INTO reads a consistent
 * snapshot from a fresh read-only connection, so the services keep running while it is taken.
 *
 * Reasons: manual · daily (the schedule in settings `backup`) · pre-upgrade · pre-restore. Pruning keeps
 * everything younger than keepDays, and additionally the newest keepUpgrade pre-upgrade backups.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SERVER_ACTOR, type Access, type Actor } from "./access";
import { HttpError } from "./http";

export const DB_NAMES = ["annotations", "access", "kb"] as const;
export type DbName = (typeof DB_NAMES)[number];
const REASONS = ["manual", "daily", "pre-upgrade", "pre-restore"] as const;
export type Reason = (typeof REASONS)[number];
const ID_RE = /^\d{8}-\d{6}-(manual|daily|pre-upgrade|pre-restore)$/;

export interface Schedule {
  enabled: boolean;
  hour: number; // China time, 0–23
  keepDays: number;
  keepUpgrade: number;
}
export const DEFAULT_SCHEDULE: Schedule = { enabled: true, hour: 3, keepDays: 14, keepUpgrade: 5 };

export interface BackupInfo {
  id: string;
  at: string;
  reason: Reason;
  actor: string;
  version: string;
  files: { db: DbName; size: number }[];
  size: number;
}

/**
 * What a restore needs from the running services: close a database before its file is replaced, reopen it after.
 * `access` gets the backup time: the admin action log written since then must survive the restore.
 */
export interface RestoreHooks {
  annotations: () => () => void;
  access: (since: string) => () => void;
  kb: (replace: () => void) => Promise<void>;
}

const chinaParts = (d: Date) => {
  const s = new Date(d.getTime() + 8 * 3_600_000).toISOString();
  return { day: s.slice(0, 10), hour: Number(s.slice(11, 13)), stamp: s.slice(0, 19).replace(/[-:]/g, "").replace("T", "-") };
};

export class Backups {
  readonly dir: string;
  private files: Record<DbName, string>;
  private timer: NodeJS.Timeout;
  private running = false;

  constructor(
    dataDir: string,
    files: Record<DbName, string>,
    private access: Access,
    private version: () => string,
  ) {
    this.dir = path.join(dataDir, "backups");
    this.files = files;
    this.timer = setInterval(() => this.tick(), 60_000);
    this.timer.unref();
  }

  close(): void {
    clearInterval(this.timer);
  }

  schedule(): Schedule {
    return { ...DEFAULT_SCHEDULE, ...(this.access.getSetting<Partial<Schedule>>("backup") ?? {}) };
  }

  setSchedule(raw: Record<string, unknown>, actor: Actor): Schedule {
    const cur = this.schedule();
    const int = (v: unknown, field: string, lo: number, hi: number) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < lo || n > hi) throw new HttpError(400, `${field}必须是 ${lo} 到 ${hi} 之间的整数`);
      return n;
    };
    const next: Schedule = {
      enabled: raw.enabled === undefined ? cur.enabled : raw.enabled === true,
      hour: raw.hour === undefined ? cur.hour : int(raw.hour, "备份时间", 0, 23),
      keepDays: raw.keepDays === undefined ? cur.keepDays : int(raw.keepDays, "保留天数", 1, 3650),
      keepUpgrade: raw.keepUpgrade === undefined ? cur.keepUpgrade : int(raw.keepUpgrade, "升级前备份保留份数", 1, 100),
    };
    this.access.setSetting("backup", next);
    this.access.log(actor, "backup.schedule", null, `${next.enabled ? `每天 ${next.hour}:00` : "停用定时备份"}，保留 ${next.keepDays} 天，升级前备份保留 ${next.keepUpgrade} 份`);
    return next;
  }

  lastError(): { at: string; message: string } | null {
    return this.access.getSetting<{ at: string; message: string }>("backup.lastError");
  }

  list(): BackupInfo[] {
    if (!fs.existsSync(this.dir)) return [];
    const out: BackupInfo[] = [];
    for (const id of fs.readdirSync(this.dir)) {
      if (!ID_RE.test(id)) continue;
      try {
        out.push(JSON.parse(fs.readFileSync(path.join(this.dir, id, "meta.json"), "utf8")) as BackupInfo);
      } catch {
        // half-written or foreign directory: not listed
      }
    }
    return out.sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  private dirOf(id: string): string {
    if (!ID_RE.test(id) || !fs.existsSync(path.join(this.dir, id, "meta.json"))) throw new HttpError(404, "备份不存在");
    return path.join(this.dir, id);
  }

  /** Takes a snapshot of every database that exists. Synchronous: callers rely on it being complete on return. */
  create(reason: Reason, actor: Actor): BackupInfo {
    if (this.running) throw new HttpError(409, "已有备份在进行");
    this.running = true;
    const now = new Date();
    let id = `${chinaParts(now).stamp}-${reason}`;
    for (let i = 1; fs.existsSync(path.join(this.dir, id)); i++) id = `${chinaParts(new Date(now.getTime() + i * 1000)).stamp}-${reason}`;
    const dest = path.join(this.dir, id);
    try {
      fs.mkdirSync(dest, { recursive: true });
      const files: BackupInfo["files"] = [];
      for (const db of DB_NAMES) {
        const src = this.files[db];
        if (!fs.existsSync(src)) continue;
        const out = path.join(dest, `${db}.sqlite`);
        const conn = new DatabaseSync(src, { readOnly: true });
        try {
          conn.exec("PRAGMA busy_timeout = 5000");
          conn.prepare("VACUUM INTO ?").run(out);
        } finally {
          conn.close();
        }
        files.push({ db, size: fs.statSync(out).size });
      }
      const info: BackupInfo = { id, at: now.toISOString(), reason, actor: actor.label, version: this.version(), files, size: files.reduce((s, f) => s + f.size, 0) };
      fs.writeFileSync(path.join(dest, "meta.json"), JSON.stringify(info, null, 2));
      this.access.log(actor, "backup.create", `backup:${id}`, `${files.map((f) => f.db).join("、")}，${(info.size / 1024).toFixed(0)} KB`);
      this.access.setSetting("backup.lastError", null);
      return info;
    } catch (e) {
      fs.rmSync(dest, { recursive: true, force: true });
      const message = (e as Error).message;
      this.access.setSetting("backup.lastError", { at: now.toISOString(), message });
      throw new HttpError(500, `备份失败：${message}`);
    } finally {
      this.running = false;
    }
  }

  remove(id: string, actor: Actor): void {
    fs.rmSync(this.dirOf(id), { recursive: true, force: true });
    this.access.log(actor, "backup.delete", `backup:${id}`, null);
  }

  /** Streams the backup as <id>.tar.gz (tar ships with Linux and with Windows 10+). */
  download(id: string, res: ServerResponse): void {
    this.dirOf(id);
    const tar = spawn("tar", ["-czf", "-", "-C", this.dir, id], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/gzip");
    res.setHeader("Content-Disposition", `attachment; filename="viewer-backup-${id}.tar.gz"`);
    res.setHeader("Cache-Control", "no-store");
    tar.stdout.pipe(res);
    tar.on("error", () => res.destroy());
  }

  /**
   * Replaces the chosen databases with the backup's copies. A pre-restore backup of the current state comes first,
   * so a restore can itself be undone.
   */
  async restore(id: string, dbs: DbName[], hooks: RestoreHooks, actor: Actor): Promise<BackupInfo> {
    const src = this.dirOf(id);
    const meta = JSON.parse(fs.readFileSync(path.join(src, "meta.json"), "utf8")) as BackupInfo;
    const chosen = dbs.filter((d) => meta.files.some((f) => f.db === d));
    if (!chosen.length) throw new HttpError(400, "这份备份里没有所选的数据库");
    const safety = this.create("pre-restore", actor);
    const put = (db: DbName) => {
      const target = this.files[db];
      const tmp = `${target}.restore-tmp`;
      fs.copyFileSync(path.join(src, `${db}.sqlite`), tmp);
      for (const ext of ["-wal", "-shm"]) fs.rmSync(target + ext, { force: true });
      fs.renameSync(tmp, target);
    };
    for (const db of chosen) {
      if (db === "kb") await hooks.kb(() => put("kb"));
      else {
        const resume = db === "access" ? hooks.access(meta.at) : hooks.annotations();
        try {
          put(db);
        } finally {
          resume();
        }
      }
    }
    this.access.log(actor, "backup.restore", `backup:${id}`, `恢复 ${chosen.join("、")}；恢复前状态已备份为 ${safety.id}`);
    return safety;
  }

  /** Daily backup at the scheduled hour (China time), then pruning. */
  private tick(): void {
    try {
      const s = this.schedule();
      const now = chinaParts(new Date());
      if (s.enabled && now.hour === s.hour && !this.list().some((b) => b.reason === "daily" && chinaParts(new Date(b.at)).day === now.day)) {
        this.create("daily", SERVER_ACTOR);
      }
      this.prune(s);
    } catch (e) {
      console.warn(`[backup] ${(e as Error).message}`);
    }
  }

  prune(s: Schedule = this.schedule()): void {
    const cut = new Date(Date.now() - s.keepDays * 86_400_000).toISOString();
    const keepUpgrade = new Set(this.list().filter((b) => b.reason === "pre-upgrade").slice(0, s.keepUpgrade).map((b) => b.id));
    for (const b of this.list()) if (b.at < cut && !keepUpgrade.has(b.id)) fs.rmSync(path.join(this.dir, b.id), { recursive: true, force: true });
  }
}
