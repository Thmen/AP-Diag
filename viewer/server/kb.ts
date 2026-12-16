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
const shared = globalThis as typeof globalThis & { __isoKb?: { child: ChildProcess | null; starting: boolean } };
const state = (shared.__isoKb ??= { child: null, starting: false });

async function start(repoRoot: string): Promise<void> {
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

function launch(repoRoot: string): void {
  const args = ["run", "--project", "scripts", "--extra", "kb", "scripts/iso_kb_serve.py", "serve", "--port", String(KB_PORT)];
  const proc = spawn("uv", args, { cwd: repoRoot, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: "1" } });
  state.child = proc;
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
  // On Windows killing uv.exe leaves the Python child holding the port; end the whole tree.
  const stop = () => {
    if (proc.exitCode !== null || !proc.pid) return;
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    else proc.kill();
  };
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
