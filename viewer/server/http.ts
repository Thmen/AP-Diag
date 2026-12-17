/**
 * Shared HTTP plumbing for the viewer's API middleware (annotations, visits, admin): JSON in and out, the client IP,
 * per-IP limits with the failed-token lockout, and the token + role gate.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { atLeast, ROLE_NAMES, type Access, type Principal, type Role } from "./access";

export const FAILS_BEFORE_LOCK = 8;
export const FAIL_WINDOW_MS = 10 * 60_000;
export const LOCK_MS = 10 * 60_000;

export class HttpError extends Error {
  readonly status: number;
  readonly headers: Record<string, string>;
  constructor(status: number, message: string, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

export const bad = (message: string) => new HttpError(400, message);

export function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(payload);
}

export function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
  if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return Promise.reject(new HttpError(415, "Content-Type 必须是 application/json"));
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size <= limit) chunks.push(c);
    });
    req.on("end", () => {
      if (size > limit) return reject(new HttpError(413, `请求体不能超过 ${Math.round(limit / 1024)} KB`));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(bad("请求体不是有效的 JSON"));
      }
    });
    req.on("error", reject);
  });
}

/** Wraps a route so HttpErrors become JSON responses and anything else a logged 500. */
export function handler(tag: string, route: (req: IncomingMessage, res: ServerResponse) => Promise<void>) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      await route(req, res);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message }, e.headers);
      console.error(`[${tag}]`, e);
      if (!res.headersSent) send(res, 500, { error: "服务器内部错误" });
    }
  };
}

export function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  let ip = req.socket.remoteAddress ?? "unknown";
  if (trustProxy) {
    const fwd = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
    if (fwd) ip = fwd;
  }
  return ip.replace(/^::ffff:/, "").slice(0, 64);
}

export function bearer(header: string | undefined): string {
  return /^Bearer (\S+)$/.exec(header ?? "")?.[1] ?? "";
}

export class Limits {
  private hits = new Map<string, number[]>();
  private fails = new Map<string, { times: number[]; until: number }>();

  allow(bucket: string, limit: number, windowMs: number, now: number): boolean {
    const recent = (this.hits.get(bucket) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      this.hits.set(bucket, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(bucket, recent);
    return true;
  }

  lockedFor(ip: string, now: number): number {
    return Math.max(0, Math.ceil(((this.fails.get(ip)?.until ?? 0) - now) / 1000));
  }

  fail(ip: string, now: number): void {
    const f = this.fails.get(ip) ?? { times: [], until: 0 };
    f.times = f.times.filter((t) => now - t < FAIL_WINDOW_MS);
    f.times.push(now);
    if (f.times.length >= FAILS_BEFORE_LOCK) {
      f.until = now + LOCK_MS;
      f.times = [];
    }
    this.fails.set(ip, f);
  }

  /** IPs that are locked out or have recent failed token checks (admin panel). */
  failures(now: number): { ip: string; lockedFor: number; recentFailures: number }[] {
    return [...this.fails]
      .map(([ip, f]) => ({ ip, lockedFor: Math.max(0, Math.ceil((f.until - now) / 1000)), recentFailures: f.times.filter((t) => now - t < FAIL_WINDOW_MS).length }))
      .filter((x) => x.lockedFor > 0 || x.recentFailures > 0)
      .sort((a, b) => b.lockedFor - a.lockedFor || b.recentFailures - a.recentFailures);
  }

  unlock(ip: string): boolean {
    return this.fails.delete(ip);
  }

  prune(now: number): void {
    for (const [k, v] of this.hits) if (!v.some((t) => now - t < 60_000)) this.hits.delete(k);
    for (const [k, v] of this.fails) if (v.until < now && !v.times.some((t) => now - t < FAIL_WINDOW_MS)) this.fails.delete(k);
  }
}

/** Token + role check for one request; a missing or wrong token counts towards the IP lockout. */
export function authorize(req: IncomingMessage, ip: string, access: Access, limits: Limits, need: Role): Principal {
  const now = Date.now();
  const locked = limits.lockedFor(ip, now);
  if (locked > 0) throw new HttpError(429, `口令错误次数过多，请 ${Math.ceil(locked / 60)} 分钟后再试`, { "Retry-After": String(locked) });
  const token = bearer(req.headers.authorization);
  const who = token ? access.verify(token, ip) : null;
  if (!who) {
    limits.fail(ip, now);
    throw new HttpError(401, token ? "口令无效、已吊销或已过期" : "需要口令：Authorization: Bearer <口令>", { "WWW-Authenticate": "Bearer" });
  }
  if (!atLeast(who.role, need)) throw new HttpError(403, `这个口令是「${ROLE_NAMES[who.role]}」，需要「${ROLE_NAMES[need]}」或以上`);
  return who;
}
