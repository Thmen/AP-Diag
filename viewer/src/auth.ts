/**
 * The one access token this browser holds (viewer/ADMIN_PANEL_DESIGN.md §4): annotations, the stats detail and the
 * admin panel all use it. Tokens from before the admin panel (key viewer.ann.token) no longer work and are dropped.
 */

const TOKEN_KEY = "viewer.token";
const LEGACY_KEY = "viewer.ann.token";
export const TOKEN_EVENT = "viewer-token";

export type Role = "reader" | "annotator" | "admin";

/** GET /api/me: who the stored token belongs to. */
export interface Me {
  tokenId: number;
  role: Role;
  roleName: string;
  label: string;
  holder: string | null;
  group: string;
  shared: boolean;
  expiresAt: string | null;
}

localStorage.removeItem(LEGACY_KEY);

export function storedToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? "";
}

/** Saves (or with null forgets) the token and tells every part of the page that holds one. */
export function storeToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  dispatchEvent(new Event(TOKEN_EVENT));
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** JSON request to the viewer's own API; errors carry the server's message. */
export async function api<T>(path: string, opts: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const token = opts.token === undefined ? storedToken() : opts.token;
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? "GET",
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError(0, "无法连接服务器");
  }
  if (!(res.headers.get("content-type") ?? "").includes("application/json"))
    throw new ApiError(res.status, res.status === 404 ? "服务端接口不可用：需用 pnpm dev / pnpm serve 启动（纯静态托管没有这组接口）" : `请求失败（${res.status}）`);
  const data = (await res.json()) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `请求失败（${res.status}）`);
  return data as T;
}

export const fetchMe = (token: string) => api<Me>("/api/me", { token });

export const ROLE_LABEL: Record<Role, string> = { reader: "读者", annotator: "批注者", admin: "管理员" };

/** Copies text; navigator.clipboard only exists on HTTPS or localhost, the LAN reader is plain http://<ip>. */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to the old way
    }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  return ok;
}
