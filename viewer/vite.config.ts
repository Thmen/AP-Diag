import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { annotations } from "./server/annotations";
import { kbProxy, kbService } from "./server/kb";

const SPEC_ROOT = path.resolve(__dirname, "../autosar/dm");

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

// Local only by default. For a trusted LAN: `vite preview --host 0.0.0.0` (or set VIEWER_HOST);
// open it by hostname with VIEWER_ALLOWED_HOSTS=name1,name2 (IP addresses are always accepted).
const host = process.env.VIEWER_HOST || undefined;
const allowedHosts = process.env.VIEWER_ALLOWED_HOSTS?.split(",").map((s) => s.trim()).filter(Boolean);
// strictPort: never drift to 5181 (the query service's port) when 5180 is still held during a config reload.
const net = { port: 5180, strictPort: true, host, proxy: kbProxy(), ...(allowedHosts?.length ? { allowedHosts } : {}) };

export default defineConfig({
  plugins: [react(), specFiles(), annotations({ dataDir: path.resolve(__dirname, "data") }), kbService(path.resolve(__dirname, ".."))],
  server: net,
  preview: net,
});
