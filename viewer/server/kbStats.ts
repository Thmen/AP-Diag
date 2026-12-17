/**
 * Query-service (MCP / REST) usage for the visit counter and the stats page (stats.ts), read from the service's own audit log
 * (viewer/data/kb.sqlite, table `requests`, written by scripts/iso_kb/security.py). Opened read-only; nothing is
 * written here, and when the service has never run the stats are simply absent.
 *
 * One row per tool call (search, get_clause, …) or resource read; MCP handshakes and tool listings are not logged
 * by the service, so they are not counted. Rows whose tool is a path (`/mcp`, `/kb/v1/…`) were refused before
 * reaching a tool (bad token, lockout, rate limit) and are counted as `denied`.
 */

import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export interface KbIfaceSummary {
  calls: number;
  today: number;
  ips: number;
  todayIps: number;
  denied: number;
}

export interface KbSummary {
  mcp: KbIfaceSummary;
  rest: KbIfaceSummary;
}

const CALL = "tool NOT LIKE '/%'";

function chinaDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export class KbStats {
  readonly file: string;
  private db: DatabaseSync | null = null;

  /** `repoRoot` resolves a relative KB_DB the same way the Python service does (it runs from the repository root). */
  constructor(dataDir: string, repoRoot: string) {
    const env = process.env.KB_DB;
    this.file = env ? path.resolve(repoRoot, env) : path.join(dataDir, "kb.sqlite");
  }

  private open(): DatabaseSync | null {
    if (this.db) return this.db;
    if (!fs.existsSync(this.file)) return null;
    try {
      this.db = new DatabaseSync(this.file, { readOnly: true });
      this.db.exec("PRAGMA busy_timeout = 2000");
    } catch (e) {
      console.warn(`[visits] 无法读取查询服务审计库 ${this.file}：${(e as Error).message}`);
      this.db = null;
    }
    return this.db;
  }

  close() {
    this.db?.close();
    this.db = null;
  }

  private all<T>(sql: string, ...args: SQLInputValue[]): T[] {
    return this.rows<T>(sql, ...args) ?? [];
  }

  /** `token_id` when the audit log has it (query service with per-token access), else NULL, for SELECT lists. */
  tokenColumn(): string {
    const cols = this.rows<{ name: string }>("PRAGMA table_info(requests)") ?? [];
    return cols.some((c) => c.name === "token_id") ? "token_id" : "NULL AS token_id";
  }

  /** Rows of a query, or null when the query service has never run (no database or no table yet). */
  rows<T>(sql: string, ...args: SQLInputValue[]): T[] | null {
    const db = this.open();
    if (!db) return null;
    try {
      return db.prepare(sql).all(...args) as unknown as T[];
    } catch {
      return null;
    }
  }

  summary(): KbSummary | null {
    if (!this.open()) return null;
    const day = chinaDay();
    const rows = this.all<{ iface: string; calls: number; today: number; ips: number; todayIps: number; denied: number }>(
      `SELECT iface,
              sum(${CALL}) AS calls,
              sum(${CALL} AND day = ?) AS today,
              count(DISTINCT CASE WHEN ${CALL} THEN source_ip END) AS ips,
              count(DISTINCT CASE WHEN ${CALL} AND day = ? THEN source_ip END) AS todayIps,
              sum(NOT (${CALL})) AS denied
         FROM requests GROUP BY iface`,
      day,
      day,
    );
    const pick = (iface: string): KbIfaceSummary => {
      const r = rows.find((x) => x.iface === iface);
      return {
        calls: Number(r?.calls ?? 0),
        today: Number(r?.today ?? 0),
        ips: Number(r?.ips ?? 0),
        todayIps: Number(r?.todayIps ?? 0),
        denied: Number(r?.denied ?? 0),
      };
    };
    return { mcp: pick("mcp"), rest: pick("rest") };
  }
}
