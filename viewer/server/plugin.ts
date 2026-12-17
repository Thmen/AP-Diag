/**
 * The viewer's server side as one Vite plugin (dev and preview): access tokens, annotations and visits, the admin
 * API with backups, ops and upgrades. See viewer/ADMIN_PANEL_DESIGN.md.
 *
 *   /api/annotations  annotations.ts   reader / annotator token
 *   /api/visits       annotations.ts   counts open; detail with an admin token
 *   /api/banner       admin.ts         open
 *   /api/me           admin.ts         any valid token
 *   /api/admin        admin.ts         admin token
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { Access } from "./access";
import { Admin } from "./admin";
import { AnnotationService } from "./annotations";
import { Backups, type RestoreHooks } from "./backup";
import { Limits } from "./http";
import { kbProcess, restartKb } from "./kb";
import { deployInfo, Ops } from "./ops";
import { Upgrades } from "./upgrade";

export interface BackendOptions {
  /** viewer/data: databases, tokens, backups, logs (git-ignored). */
  dataDir: string;
  /** The checkout root (AP-DM or the deploy repo), where DEPLOY_SOURCE, start.sh and upgrade.sh live. */
  root: string;
}

type Host = {
  middlewares: { use: (path: string, fn: (req: IncomingMessage, res: ServerResponse) => void) => void };
  httpServer?: { once: (e: string, fn: () => void) => void } | null;
  config: { logger: { info: (m: string) => void; warn: (m: string) => void } };
};

export function backend(opts: BackendOptions): Plugin {
  const mount = (server: Host) => {
    const log = server.config.logger;
    const retired = Access.retireLegacy(opts.dataDir);
    const access = new Access(opts.dataDir);
    const boot = access.bootstrapAdmin(opts.dataDir);
    const limits = new Limits();
    const annotations = new AnnotationService({ dataDir: opts.dataDir, access, limits });
    const info = deployInfo(opts.root);
    const backups = new Backups(opts.dataDir, { annotations: annotations.dbFile, access: access.file, kb: annotations.kb.file }, access, () => info.version);
    const restoreHooks: RestoreHooks = {
      annotations: () => annotations.suspend(),
      access: (since) => {
        const log = access.eventsSince(since);
        const resume = access.suspend();
        return () => {
          resume();
          access.importEvents(log);
        };
      },
      kb: async (replace) => {
        annotations.kb.close();
        if (kbProcess().managed) await restartKb(replace);
        else replace();
      },
    };
    const ops = new Ops(opts.root, opts.dataDir, access, info);
    const upgrades = new Upgrades(opts.root, opts.dataDir, access, backups, info);
    const admin = new Admin({ dataDir: opts.dataDir, access, limits, annotations, backups, restoreHooks, ops, upgrades });

    server.middlewares.use("/api/annotations", (req, res) => void annotations.handle(req, res));
    server.middlewares.use("/api/visits", (req, res) => void annotations.handleVisits(req, res));
    server.middlewares.use("/api/banner", (req, res) => void admin.handleBanner(req, res));
    server.middlewares.use("/api/me", (req, res) => void admin.handleMe(req, res));
    server.middlewares.use("/api/admin", (req, res) => void admin.handle(req, res));
    server.httpServer?.once("close", () => {
      backups.close();
      annotations.close();
      access.close();
    });

    log.info(`  批注：数据库 ${annotations.dbFile}`);
    log.info(`  口令：${access.file}（管理面板 #/admin）`);
    if (boot.created) log.warn(`  口令：已生成初始管理员口令，写在 ${boot.file}；用它登录管理面板后请在面板里删除该文件`);
    for (const r of retired) log.warn(`  口令：${r}；请到管理面板签发新口令`);
  };
  return {
    name: "viewer-backend",
    configureServer: (server) => mount(server as unknown as Host),
    configurePreviewServer: (server) => mount(server as unknown as Host),
  };
}
