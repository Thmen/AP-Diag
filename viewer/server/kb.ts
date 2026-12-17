/**
 * ISO spec query service (scripts/iso_kb, Python): Vite proxies /kb and /mcp to it on loopback, and starts it
 * together with `pnpm dev` / `pnpm serve` unless KB_SERVICE=0 or one is already answering on the port.
 *
 * The service checks its own token, limits and audit; Vite only contributes the host check (allowedHosts)
 * and X-Forwarded-For (xfwd), from which the service takes the client IP.
 *
 * Environment: KB_PORT (default: the viewer port + 1, i.e. 5181 in dev and 28889 behind the deployment's 28888),
 * KB_SERVICE=0 (do not start it; the proxy still forwards).
 */

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import type { Plugin, ProxyOptions } from "vite";

export const KB_PORT = Number(process.env.KB_PORT) || (Number(process.env.VIEWER_PORT) || 5180) + 1;
const TARGET = `http://127.0.0.1:${KB_PORT}`;

export function kbProxy(): Record<string, ProxyOptions> {
  const opts: ProxyOptions = { target: TARGET, xfwd: true, changeOrigin: false };
  return { "/kb": opts, "/mcp": opts };
}

async function running(): Promise<boolean> {
  try {
    const r = await fetch(`${TARGET}/kb/health`, { signal: AbortSignal.timeout(1500) });
    return r.ok && (await r.json()).service === "iso-kb";
  } catch {
    return false;
  }
}

// Vite re-evaluates this module on every config reload; the child (or a start in progress) must outlive that.
interface KbState {
  child: ChildProcess | null;
  starting: boolean;
  repoRoot: string;
  startedAt: string | null;
  hooked: boolean;
}
const shared = globalThis as typeof globalThis & { __isoKb?: KbState };
const state = (shared.__isoKb ??= { child: null, starting: false, repoRoot: "", startedAt: null, hooked: false });

async function start(repoRoot: string): Promise<void> {
  state.repoRoot = repoRoot;
  if (process.env.KB_SERVICE === "0" || state.child || state.starting) return;
  state.starting = true;
  try {
    if (await running()) {
      console.log(`[kb] 查询服务已在 ${TARGET} 运行，直接代理 /kb 与 /mcp`);
      return;
    }
    launch(repoRoot);
  } finally {
    state.starting = false;
  }
}

/** For the admin panel: whether this process runs the query service, and since when. */
export function kbProcess(): { managed: boolean; pid: number | null; startedAt: string | null; port: number } {
  const alive = !!state.child && state.child.exitCode === null;
  return { managed: alive, pid: alive ? state.child!.pid ?? null : null, startedAt: alive ? state.startedAt : null, port: KB_PORT };
}

/** GET /kb/health of the running service, or null when nothing answers. */
export async function kbHealth(): Promise<Record<string, unknown> | null> {
  try {
    const r = await fetch(`${TARGET}/kb/health`, { signal: AbortSignal.timeout(2000) });
    return r.ok ? ((await r.json()) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function stopChild(proc: ChildProcess): void {
  if (proc.exitCode !== null || !proc.pid) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
  else proc.kill();
}

/**
 * Stops the query service this process started and starts it again (admin panel). `between` runs while it is down,
 * e.g. to replace kb.sqlite during a restore.
 */
export async function restartKb(between?: () => void): Promise<void> {
  if (process.env.KB_SERVICE === "0") throw new Error("KB_SERVICE=0：查询服务不由阅读器管理");
  if (!state.repoRoot) throw new Error("查询服务尚未初始化");
  const proc = state.child;
  if (proc && proc.exitCode === null) {
    const exited = new Promise<void>((resolve) => proc.once("exit", () => resolve()));
    stopChild(proc);
    await Promise.race([exited, new Promise((r) => setTimeout(r, 10_000))]);
  } else if (await running()) throw new Error(`${TARGET} 上的查询服务不是本进程启动的，无法从这里重启`);
  state.child = null;
  for (let i = 0; i < 20 && (await running()); i++) await new Promise((r) => setTimeout(r, 250));
  try {
    between?.();
  } finally {
    launch(state.repoRoot);
  }
}

function launch(repoRoot: string): void {
  const args = ["run", "--project", "scripts", "--extra", "kb", "scripts/iso_kb_serve.py", "serve", "--port", String(KB_PORT)];
  const proc = spawn("uv", args, { cwd: repoRoot, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: "1" } });
  state.child = proc;
  state.startedAt = new Date().toISOString();
  const relay = (buf: Buffer) => {
    for (const line of buf.toString("utf8").split(/\r?\n/)) if (line.trim()) console.log(`[kb] ${line}`);
  };
  proc.stdout?.on("data", relay);
  proc.stderr?.on("data", relay);
  proc.on("error", (e) => {
    console.warn(`[kb] 无法启动查询服务（需要 uv）：${e.message}；/kb 与 /mcp 不可用，阅读器不受影响`);
    if (state.child === proc) state.child = null;
  });
  proc.on("exit", (code) => {
    if (state.child === proc) state.child = null;
    if (code) console.warn(`[kb] 查询服务已退出（代码 ${code}）`);
  });
  // On Windows killing uv.exe leaves the Python child holding the port; stopChild ends the whole tree.
  if (state.hooked) return;
  state.hooked = true;
  const stop = () => state.child && stopChild(state.child);
  process.once("exit", stop);
  for (const sig of ["SIGINT", "SIGTERM"] as const)
    process.once(sig, () => {
      stop();
      process.exit(0);
    });
}

/** `repoRoot`: the AP-DM checkout (the service runs from its `scripts/` uv project). */
export function kbService(repoRoot: string): Plugin {
  return {
    name: "iso-kb-service",
    configureServer() {
      void start(repoRoot);
    },
    configurePreviewServer() {
      void start(repoRoot);
    },
  };
}
