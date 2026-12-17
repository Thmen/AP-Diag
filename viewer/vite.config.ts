import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { kbProxy, kbService } from "./server/kb";
import { backend } from "./server/plugin";

const SPEC_ROOT = path.resolve(__dirname, "../autosar/dm");
// Runtime data (databases, tokens, backups, logs); the query service reads the same variable.
const DATA_DIR = process.env.VIEWER_DATA_DIR ? path.resolve(process.env.VIEWER_DATA_DIR) : path.resolve(__dirname, "data");

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8",
};

/** Serves autosar/dm/** under /spec/** (with HTTP Range, so pdf.js can stream large PDFs). */
function specFiles(): Plugin {
  const handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
    const file = path.resolve(SPEC_ROOT, "." + rel);
    if (!file.startsWith(SPEC_ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next();
    const size = fs.statSync(file).size;
    res.setHeader("Content-Type", MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "no-cache");
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
    if (m) {
      const start = m[1] ? Number(m[1]) : size - Number(m[2]);
      const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
      res.setHeader("Content-Length", String(end - start + 1));
      fs.createReadStream(file, { start, end }).pipe(res);
    } else {
      res.setHeader("Content-Length", String(size));
      fs.createReadStream(file).pipe(res);
    }
  };
  return {
    name: "spec-files",
    configureServer(server) {
      server.middlewares.use("/spec", handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use("/spec", handler);
    },
  };
}

/** Footer version: release tag and AP-DM commit from the deploy repo's DEPLOY_SOURCE, or `dev` in AP-DM itself. */
function viewerVersion(): string {
  const stamp = path.resolve(__dirname, "../DEPLOY_SOURCE");
  if (fs.existsSync(stamp)) {
    const text = fs.readFileSync(stamp, "utf8");
    const field = (k: string) => new RegExp(`^${k}=(\\S+)$`, "m").exec(text)?.[1];
    const commit = field("commit")?.slice(0, 7) ?? "?";
    return `${field("version") ?? "未发布"} · ${commit}${field("dirty") === "yes" ? "（含未提交改动）" : ""}`;
  }
  try {
    return `dev · ${execSync("git rev-parse --short HEAD", { cwd: __dirname, encoding: "utf8" }).trim()}`;
  } catch {
    return "dev";
  }
}

// Local only by default. For a trusted LAN: `vite preview --host 0.0.0.0` (or set VIEWER_HOST);
// open it by hostname with VIEWER_ALLOWED_HOSTS=name1,name2 (IP addresses are always accepted).
const host = process.env.VIEWER_HOST || undefined;
const allowedHosts = process.env.VIEWER_ALLOWED_HOSTS?.split(",").map((s) => s.trim()).filter(Boolean);
// VIEWER_PORT: the deployment scripts default it to 28888; local dev keeps 5180.
const port = Number(process.env.VIEWER_PORT) || 5180;
// strictPort: never drift onto the query service's port (ours + 1) when ours is still held during a config reload.
const net = { port, strictPort: true, host, proxy: kbProxy(), ...(allowedHosts?.length ? { allowedHosts } : {}) };

export default defineConfig({
  plugins: [react(), specFiles(), backend({ dataDir: DATA_DIR, root: path.resolve(__dirname, "..") }), kbService(path.resolve(__dirname, ".."))],
  server: net,
  preview: net,
  define: { "import.meta.env.VITE_VIEWER_VERSION": JSON.stringify(viewerVersion()) },
});
