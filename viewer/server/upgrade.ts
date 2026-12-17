/**
 * Releases and upgrades for the admin panel (viewer/ADMIN_PANEL_DESIGN.md §10). Only in the deploy repo, and only
 * when the viewer is supervised (start.sh or systemd), because the upgrade ends with a restart.
 *
 * Files in <dataDir>:
 *   upgrade.json    the job, written here: id, target, from, actor, pid, startedAt, banner
 *   upgrade.state   key=value progress written by upgrade.sh: status (running | restarting | done | failed), step, exit, at
 *   upgrade.log     the script's output
 *   upgrade-run.sh  the copy of upgrade.sh that runs (a checkout may replace the original mid-run)
 * The upgrade restarts this process. The new process reconciles a job left in `restarting`: done if it now runs the
 * target release, else failed; and it takes down the banner the upgrade put up.
 */

import { execFile, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { Access, Actor } from "./access";
import type { Backups } from "./backup";
import { HttpError } from "./http";
import { supervisor, type DeployInfo } from "./ops";

const run = promisify(execFile);
const TAG_RE = /^v\d{4}\.\d{2}\.\d{2}(\.\d+)?$/;
const STALE_MS = 15 * 60_000;

export interface Job {
  id: string;
  target: string;
  from: string;
  actor: string;
  pid: number | null;
  startedAt: string;
  banner: boolean;
}

export interface Banner {
  text: string;
  level: "info" | "warn";
  startsAt: string | null;
  endsAt: string | null;
  /** Set when an upgrade put it up, so the upgrade can take it down again. */
  auto?: string;
}

function parseState(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1);
  }
  return out;
}

const alive = (pid: number | null) => {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export class Upgrades {
  private jobFile: string;
  private stateFile: string;
  readonly logFile: string;
  private startedAt = Date.now();

  constructor(
    private root: string,
    private dataDir: string,
    private access: Access,
    private backups: Backups,
    private info: DeployInfo,
  ) {
    this.jobFile = path.join(dataDir, "upgrade.json");
    this.stateFile = path.join(dataDir, "upgrade.state");
    this.logFile = path.join(dataDir, "upgrade.log");
    this.reconcile();
  }

  /** Why upgrades are not offered here, or null when they are. */
  unavailable(): string | null {
    if (!this.info.deployRepo) return "只在部署仓里可用（开发仓库请用 git 和同步脚本）";
    if (!fs.existsSync(path.join(this.root, ".git"))) return "部署目录不是 git 检出，无法切换版本";
    if (!fs.existsSync(path.join(this.root, "upgrade.sh"))) return "部署目录里没有 upgrade.sh（请先手动升级一次到包含它的版本）";
    if (supervisor() === "none") return "阅读器不是由 start.sh 或 systemd 托管，升级后无法自动重启";
    return null;
  }

  private git(args: string[], timeout = 15_000) {
    return run("git", args, { cwd: this.root, timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
  }

  async versions() {
    const why = this.unavailable();
    if (why) return { available: false as const, reason: why, current: this.info };
    let fetchError: string | null = null;
    try {
      await this.git(["fetch", "--tags", "--prune", "--force", "origin"], 90_000);
    } catch (e) {
      const err = e as { stderr?: string; message: string };
      fetchError = (err.stderr || err.message).trim().split("\n").slice(-3).join("\n");
    }
    // Newest release first by version (two releases can share a creation second).
    const refs = (await this.git(["for-each-ref", "--sort=-version:refname", "--format=%(refname:short)%09%(creatordate:iso-strict)%09%(contents:subject)", "refs/tags"])).stdout;
    const head = (await this.git(["describe", "--tags", "--always"])).stdout.trim();
    const branch = (await this.git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
    let latest: string | null = null;
    try {
      latest = (await this.git(["describe", "--tags", "--abbrev=0", "origin/main"])).stdout.trim();
    } catch {
      latest = null;
    }
    const releases = refs
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const [tag, date, subject] = l.split("\t");
        return { tag, date, subject: subject ?? "", current: tag === this.info.version, latest: tag === latest };
      })
      .filter((r) => TAG_RE.test(r.tag));
    return { available: true as const, current: this.info, head, branch: branch === "HEAD" ? null : branch, latest, releases, fetchError };
  }

  private job(): Job | null {
    try {
      return JSON.parse(fs.readFileSync(this.jobFile, "utf8")) as Job;
    } catch {
      return null;
    }
  }

  private state(): Record<string, string> {
    try {
      return parseState(fs.readFileSync(this.stateFile, "utf8"));
    } catch {
      return {};
    }
  }

  private writeState(status: string, step: string, exit: string, note = ""): void {
    fs.writeFileSync(this.stateFile, `status=${status}\nstep=${step}\nexit=${exit}\nat=${new Date().toISOString()}\n${note ? `note=${note}\n` : ""}`);
  }

  /** Settles a job the restart interrupted, and takes down the upgrade's banner once the job is over. */
  private reconcile(): void {
    const job = this.job();
    if (!job) return;
    const st = this.state();
    if (st.status === "restarting" && Date.parse(st.at ?? "") < this.startedAt) {
      if (job.target === "latest" || job.target === this.info.version) this.writeState("done", "restart", "0");
      else this.writeState("failed", "restart", "", `重启后运行的仍是 ${this.info.version}`);
    } else if (st.status === "running" && !alive(job.pid) && Date.now() - Date.parse(st.at ?? job.startedAt) > 10_000) {
      this.writeState("failed", st.step ?? "?", st.exit ?? "", "升级进程已不在运行");
    }
    const now = this.state().status;
    if (now === "done" || now === "failed") {
      const b = this.access.getSetting<Banner>("banner");
      if (b?.auto === job.id) this.access.setSetting("banner", null);
    }
  }

  status() {
    this.reconcile();
    const job = this.job();
    const st = this.state();
    let log: string[] = [];
    if (fs.existsSync(this.logFile)) log = fs.readFileSync(this.logFile, "utf8").split(/\r?\n/).slice(-400);
    return { job, state: st, running: !!job && (st.status === "running" || st.status === "restarting" || (!st.status && alive(job.pid))), log, current: this.info };
  }

  start(raw: Record<string, unknown>, actor: Actor): Job {
    const why = this.unavailable();
    if (why) throw new HttpError(409, why);
    const target = String(raw.target ?? "");
    if (target !== "latest" && !TAG_RE.test(target)) throw new HttpError(400, "目标版本应为 latest 或 vYYYY.MM.DD[.N]");
    if (target !== "latest" && spawnSync("git", ["rev-parse", "-q", "--verify", `refs/tags/${target}`], { cwd: this.root, windowsHide: true }).status !== 0)
      throw new HttpError(404, `没有版本 ${target}，先刷新版本列表`);
    const cur = this.status();
    if (cur.running && Date.now() - Date.parse(cur.state.at ?? cur.job!.startedAt) < STALE_MS) throw new HttpError(409, "已有升级在进行");

    this.backups.create("pre-upgrade", actor);
    const job: Job = {
      id: `u${Date.now()}`,
      target,
      from: this.info.version,
      actor: actor.label,
      pid: null,
      startedAt: new Date().toISOString(),
      banner: raw.banner === true,
    };
    if (job.banner) {
      const banner: Banner = {
        text: `正在${target === "latest" ? "升级到最新版本" : `切换到 ${target}`}，阅读器约 1～2 分钟内可能无法访问，请稍后刷新。`,
        level: "warn",
        startsAt: null,
        endsAt: new Date(Date.now() + 30 * 60_000).toISOString(),
        auto: job.id,
      };
      this.access.setSetting("banner", banner);
    }
    const script = path.join(this.dataDir, "upgrade-run.sh");
    fs.copyFileSync(path.join(this.root, "upgrade.sh"), script);
    fs.rmSync(this.stateFile, { force: true });
    const log = fs.openSync(this.logFile, "w");
    // detached = its own session: neither start.sh's process-group stop nor this process exiting takes it down.
    const child = spawn("bash", [script, target], {
      cwd: this.root,
      detached: true,
      stdio: ["ignore", log, log],
      env: { ...process.env, UPGRADE_ROOT: this.root, UPGRADE_STATE: this.stateFile },
    });
    child.unref();
    fs.closeSync(log);
    job.pid = child.pid ?? null;
    fs.writeFileSync(this.jobFile, JSON.stringify(job, null, 2));
    this.access.log(actor, "upgrade.start", target, `从 ${job.from}${job.banner ? "，已发布升级公告" : ""}`);
    return job;
  }
}
