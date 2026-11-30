import { storedToken } from "./annotations";

/** Counts visible to anyone who can open the viewer. No IP addresses. */
export interface VisitSummary {
  views: number;
  ips: number;
  sessions: number;
  today: number;
  todayIps: number;
}

export interface VisitDetail extends VisitSummary {
  days: { day: string; views: number; ips: number }[];
  paths: { path: string; views: number }[];
  recent: { at: string; path: string; ip: string; ua: string | null }[];
}

const SESSION_KEY = "viewer.visit.session";
let lastSent = "";

function sessionId(): string {
  let s = sessionStorage.getItem(SESSION_KEY) ?? "";
  if (!/^[A-Za-z0-9_-]{8,32}$/.test(s)) {
    s = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    sessionStorage.setItem(SESSION_KEY, s);
  }
  return s;
}

/** Tells the server which URL this tab is showing. Failures are ignored: reading the spec must not depend on the counter. */
export function reportVisit(path: string): void {
  const clean = path.replace(/[\u0000-\u001F\u007F]/g, "").slice(0, 240);
  if (!clean.startsWith("/") || /\s/.test(clean)) return;
  const sig = `${sessionId()}\n${clean}`;
  if (sig === lastSent) return;
  lastSent = sig;
  void fetch("/api/visits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: clean, session: sessionId() }),
    keepalive: true,
  })
    .then((res) => {
      if (res.ok) dispatchEvent(new Event("viewer-visit"));
    })
    .catch(() => {});
}

export async function loadSummary(): Promise<VisitSummary | null> {
  try {
    const res = await fetch("/api/visits");
    if (!res.ok) return null;
    return (await res.json()) as VisitSummary;
  } catch {
    return null;
  }
}

/** IP-level detail. Requires the same token as annotations; returns null when it is missing or rejected. */
export async function loadDetail(): Promise<VisitDetail | null> {
  const token = storedToken();
  if (!token) return null;
  try {
    const res = await fetch("/api/visits/detail", { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    return (await res.json()) as VisitDetail;
  } catch {
    return null;
  }
}
