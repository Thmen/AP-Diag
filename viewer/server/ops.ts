/**
 * Runtime status, logs and restarts for the admin panel (viewer/ADMIN_PANEL_DESIGN.md §9).
 *
 * How the viewer is supervised decides what "restart" means:
 *   start.sh  (VIEWER_SUPERVISOR=start.sh, exported by start.sh)  → `bash start.sh restart` in a new session
 *   systemd   (INVOCATION_ID, set by systemd for every unit)     → `systemctl restart $SERVICE`, as root or via `sudo -n`
 *   otherwise (pnpm dev / pnpm serve on a workstation)           → not offered
 * Logs are read from fixed files only (the start.sh log, upgrade.log) or from journald for the unit.
 */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Access, Actor } from "./access";
import { HttpError } from "./http";
import { kbHealth, kbProcess } from "./kb";

export type Supervisor = "start.sh" | "systemd" | "none";
export const LOG_SOURCES = ["viewer", "upgrade", "journal"] as const;
export type LogSource = (typeof LOG_SOURCES)[number];
const TAIL_BYTES = 4 * 1024 * 1024;
const MAX_LINES = 5000;
const SERVICE = process.env.SERVICE || "apdm-viewer";

export interface DeployInfo {
  version: string;
  commit: string;
  dirty: boolean;
  deployRepo: boolean;
}

/** Release and source commit from DEPLOY_SOURCE in the deploy repo, or `dev` and the git commit in AP-DM itself. */
export function deployInfo(root: string): DeployInfo {
  const stamp = path.join(root, "DEPLOY_SOURCE");
  if (fs.existsSync(stamp)) {
    const text = fs.readFileSync(stamp, "utf8");
    const field = (k: string) => new RegExp(`^${k}=(\\S+)$`, "m").exec(text)?.[1];
    return { version: field("version") ?? "未发布", commit: (field("commit") ?? "").slice(0, 7), dirty: field("dirty") === "yes", deployRepo: true };
  }
  const r = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8", windowsHide: true });
  return { version: "dev", commit: r.status === 0 ? r.stdout.trim() : "", dirty: false, deployRepo: false };
}

export function supervisor(): Supervisor {
  if (process.env.VIEWER_SUPERVISOR === "start.sh") return "start.sh";
  if (process.env.INVOCATION_ID) return "systemd";
  return "none";
}

function version(cmd: string, args: string[]): string | null {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 5000, windowsHide: true });
  return r.status === 0 ? (r.stdout || r.stderr).trim().split("\n")[0] : null;
}

function tail(file: string, lines: number): string[] {
  if (!fs.existsSync(file)) return [];
  const size = fs.statSync(file).size;
  const start = Math.max(0, size - TAIL_BYTES);
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const all = buf.toString("utf8").split(/\r?\n/);
    if (start > 0) all.shift(); // partial first line
    if (all.at(-1) === "") all.pop();
    return all.slice(-lines);
  } finally {
    fs.closeSync(fd);
  }
}

const ERROR_RE = /error|错误|失败|exception|traceback|warn|警告|exited \(code/i;

export class Ops {
  readonly startedAt = new Date().toISOString();
  private tools: { uv: string | null; python: string | null } | null = null;

  constructor(
    private root: string,
    private dataDir: string,
    private access: Access,
    readonly info: DeployInfo,
  ) {}

  logFile(source: LogSource): string {
    if (source === "upgrade") return path.join(this.dataDir, "upgrade.log");
    return process.env.VIEWER_LOG_FILE ? path.resolve(process.env.VIEWER_LOG_FILE) : path.join(this.dataDir, "viewer.log");
  }

  async status() {
    if (!this.tools) {
      const py = path.join(this.root, "scripts/.venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
      this.tools = { uv: version("uv", ["--version"]), python: fs.existsSync(py) ? version(py, ["--version"]) : null };
    }
    const mem = process.memoryUsage();
    const files: { name: string; size: number }[] = [];
    for (const name of fs.existsSync(this.dataDir) ? fs.readdirSync(this.dataDir) : []) {
      const f = path.join(this.dataDir, name);
      const st = fs.statSync(f);
      if (st.isFile()) files.push({ name, size: st.size });
      else if (name === "backups") files.push({ name: "backups/", size: dirSize(f) });
    }
    let disk: { free: number; total: number } | null = null;
    try {
      const s = fs.statfsSync(this.dataDir);
      disk = { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
    } catch {
      disk = null;
    }
    return {
      deploy: this.info,
      supervisor: supervisor(),
      host: os.hostname(),
      platform: `${os.type()} ${os.release()}`,
      pid: process.pid,
      startedAt: this.startedAt,
      uptimeSec: Math.round(process.uptime()),
      memory: { rss: mem.rss, heapUsed: mem.heapUsed },
      loadavg: os.loadavg(),
      viewerPort: Number(process.env.VIEWER_PORT) || 5180,
      kb: { ...kbProcess(), health: await kbHealth() },
      tools: { node: process.version, ...this.tools },
      dataDir: this.dataDir,
      files: files.sort((a, b) => b.size - a.size),
      disk,
    };
  }

  logs(source: LogSource, opts: { lines: number; q: string; filter: string }) {
    const lines = Math.min(MAX_LINES, Math.max(10, opts.lines));
    let out: string[];
    let note = "";
    if (source === "journal") {
      if (supervisor() !== "systemd") return { source, lines: [], note: "阅读器不是由 systemd 托管，没有 journald 日志" };
      const r = spawnSync("journalctl", ["-u", SERVICE, "-n", String(lines * 2), "--no-pager", "-o", "short-iso"], { encoding: "utf8", timeout: 10_000 });
      if (r.status !== 0) return { source, lines: [], note: `读取 journald 失败：${(r.stderr || "").trim() || `退出码 ${r.status}`}（运行账号可能需要加入 systemd-journal 组）` };
      out = r.stdout.split("\n").filter(Boolean);
    } else {
      const file = this.logFile(source);
      out = tail(file, lines * 4);
      if (!fs.existsSync(file)) note = source === "viewer" ? `没有日志文件 ${file}（只有用 start.sh 托管时才写这个文件）` : "还没有执行过升级";
    }
    const q = opts.q.trim().toLowerCase();
    if (opts.filter === "error") out = out.filter((l) => ERROR_RE.test(l));
    else if (opts.filter === "kb") out = out.filter((l) => l.includes("[kb]"));
    if (q) out = out.filter((l) => l.toLowerCase().includes(q));
    return { source, lines: out.slice(-lines), note };
  }

  /** Restarts the whole viewer from a detached process; the caller's request is answered before it goes down. */
  restartViewer(actor: Actor): string {
    const sup = supervisor();
    if (sup === "none") throw new HttpError(409, "阅读器不是由 start.sh 或 systemd 托管（开发或手动启动），请在服务器上手动重启");
    const log = fs.openSync(path.join(this.dataDir, "restart.log"), "a");
    let cmd: string[];
    if (sup === "start.sh") cmd = ["bash", path.join(this.root, "start.sh"), "restart"];
    else cmd = process.getuid?.() === 0 ? ["systemctl", "restart", SERVICE] : ["sudo", "-n", "systemctl", "restart", SERVICE];
    this.access.log(actor, "ops.restart", "viewer", cmd.join(" "));
    // A second later, so this response gets out first. detached = a new session: start.sh stops the old
    // process group, which must not include the restarter.
    const child = spawn("bash", ["-c", 'sleep 1; exec "$@"', "restart", ...cmd], { cwd: this.root, detached: true, stdio: ["ignore", log, log] });
    child.unref();
    fs.closeSync(log);
    return sup;
  }
}

function dirSize(dir: string): number {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    n += e.isDirectory() ? dirSize(f) : fs.statSync(f).size;
  }
  return n;
}
