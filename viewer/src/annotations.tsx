import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, fetchMe, storedToken, storeToken, TOKEN_EVENT, type Me } from "./auth";

/** One reviewer note on a source block, as returned by /api/annotations (see viewer/server/annotations.ts). */
export interface Annotation {
  id: number;
  dataset: string;
  root: string;
  node: string;
  block: number;
  key: string;
  sourceHash: string | null;
  page: number | null;
  lang: string | null;
  body: string;
  author: string;
  status: "open" | "resolved";
  createdAt: string;
  updatedAt: string;
}

export interface NewNote {
  key: string;
  sourceHash: string | null;
  page: number | null;
  lang: string;
  body: string;
}

/** no-token: not connected yet · loading · ok · error: service unreachable or failing. */
export type Conn = "no-token" | "loading" | "ok" | "error";

interface Ctx {
  conn: Conn;
  error: string;
  /** Who the token belongs to (role, group, holder); null until it checked out. */
  me: Me | null;
  /** Nickname; only used with a token a group shares (a personal token signs as its holder). */
  nick: string;
  setNick: (v: string) => void;
  /** The name new notes and status changes are signed with; empty while a shared token still lacks a nickname. */
  identity: string;
  /** Connected and able to sign. */
  ready: boolean;
  /** The token's role may write (annotator or admin); readers only see the notes. */
  canWrite: boolean;
  items: Annotation[];
  byKey: Map<string, Annotation[]>;
  openCount: number;
  /** Verifies the token; on success stores it together with the nickname. */
  connect: (token: string, nick: string) => Promise<boolean>;
  disconnect: () => void;
  reload: () => Promise<void>;
  /** The mutating calls resolve to an error message, or null on success. */
  add: (n: NewNote) => Promise<string | null>;
  setStatus: (id: number, status: Annotation["status"]) => Promise<string | null>;
  remove: (id: number) => Promise<string | null>;
}

const NICK_KEY = "viewer.ann.nick";
const REFRESH_MS = 15_000;

const request = <T,>(token: string, method: string, path: string, body?: unknown) => api<T>(`/api/annotations${path}`, { method, body, token });

const AnnContext = createContext<Ctx | null>(null);

export function useAnnotations(): Ctx {
  const c = useContext(AnnContext);
  if (!c) throw new Error("useAnnotations 必须在 AnnProvider 内使用");
  return c;
}

export function AnnProvider({ dataset, children }: { dataset: string; children: ReactNode }) {
  const tokenRef = useRef(storedToken());
  const [me, setMe] = useState<Me | null>(null);
  const [nick, setNickState] = useState(() => localStorage.getItem(NICK_KEY) ?? "");
  const [items, setItems] = useState<Annotation[]>([]);
  const [conn, setConn] = useState<Conn>(tokenRef.current ? "loading" : "no-token");
  const [error, setError] = useState("");
  const lastLoad = useRef(0);
  const connRef = useRef(conn);
  connRef.current = conn;

  /** A 401 means the stored token is wrong, revoked or expired: forget it and ask again. */
  const dropToken = useCallback(() => {
    tokenRef.current = "";
    storeToken(null);
    setMe(null);
    setItems([]);
    setConn("no-token");
  }, []);

  const load = useCallback(
    async (token: string): Promise<boolean> => {
      if (!token) {
        setConn("no-token");
        return false;
      }
      try {
        const who = await fetchMe(token);
        const d = await request<{ annotations: Annotation[] }>(token, "GET", `?dataset=${encodeURIComponent(dataset)}`);
        setMe(who);
        setItems(d.annotations);
        setConn("ok");
        setError("");
        lastLoad.current = Date.now();
        return true;
      } catch (e) {
        const err = e as ApiError;
        if (err.status === 401) {
          if (token === tokenRef.current) dropToken();
          else setConn(tokenRef.current ? "ok" : "no-token");
        } else setConn("error");
        setError(err.status === 401 ? "口令无效、已吊销或已过期" : err.message);
        return false;
      }
    },
    [dataset, dropToken],
  );

  useEffect(() => {
    if (tokenRef.current) void load(tokenRef.current);
  }, [load]);

  // Another part of the page (the admin panel's sign-in) stored or dropped the token.
  useEffect(() => {
    const on = () => {
      const t = storedToken();
      if (t === tokenRef.current) return;
      tokenRef.current = t;
      setMe(null);
      setItems([]);
      if (t) {
        setConn("loading");
        void load(t);
      } else setConn("no-token");
    };
    addEventListener(TOKEN_EVENT, on);
    return () => removeEventListener(TOKEN_EVENT, on);
  }, [load]);

  // Pick up other people's notes when the window regains focus (throttled).
  useEffect(() => {
    const onFocus = () => {
      if (connRef.current === "ok" && Date.now() - lastLoad.current > REFRESH_MS) void load(tokenRef.current);
    };
    addEventListener("focus", onFocus);
    return () => removeEventListener("focus", onFocus);
  }, [load]);

  const setNick = useCallback((v: string) => {
    const s = v.slice(0, 32);
    localStorage.setItem(NICK_KEY, s);
    setNickState(s);
  }, []);

  const connect = useCallback(
    async (raw: string, nickIn: string) => {
      const t = raw.trim();
      const n = nickIn.trim();
      if (!t) return false;
      setConn("loading");
      const ok = await load(t);
      if (ok) {
        tokenRef.current = t;
        storeToken(t);
        if (n) setNick(n);
      }
      return ok;
    },
    [load, setNick],
  );

  const disconnect = useCallback(() => {
    dropToken();
    setError("");
  }, [dropToken]);

  const reload = useCallback(async () => {
    await load(tokenRef.current);
  }, [load]);

  const mutate = useCallback(
    async (fn: (token: string) => Promise<void>): Promise<string | null> => {
      try {
        await fn(tokenRef.current);
        return null;
      } catch (e) {
        const err = e as ApiError;
        if (err.status === 401) {
          dropToken();
          return "口令已失效，请重新输入";
        }
        return err.message;
      }
    },
    [dropToken],
  );

  const replace = (a: Annotation) => setItems((prev) => prev.map((x) => (x.id === a.id ? a : x)));

  const add = useCallback(
    (n: NewNote) =>
      mutate(async (t) => {
        const r = await request<{ annotation: Annotation }>(t, "POST", "", { ...n, dataset, author: me?.holder ? undefined : nick });
        setItems((prev) => [...prev, r.annotation]);
      }),
    [mutate, dataset, nick, me],
  );

  const setStatus = useCallback(
    (id: number, status: Annotation["status"]) =>
      mutate(async (t) => replace((await request<{ annotation: Annotation }>(t, "PATCH", `/${id}`, { status, actor: me?.holder ? undefined : nick })).annotation)),
    [mutate, nick, me],
  );

  const remove = useCallback(
    (id: number) =>
      mutate(async (t) => {
        await request(t, "PATCH", `/${id}`, { deleted: true, actor: me?.holder ? undefined : nick });
        setItems((prev) => prev.filter((x) => x.id !== id));
      }),
    [mutate, nick, me],
  );

  const byKey = useMemo(() => {
    const m = new Map<string, Annotation[]>();
    for (const a of [...items].sort((x, y) => x.id - y.id)) m.set(a.key, [...(m.get(a.key) ?? []), a]);
    return m;
  }, [items]);

  const identity = me ? (me.holder ?? (nick.trim() ? `${nick.trim()}（${me.group}）` : "")) : "";
  const value = useMemo<Ctx>(
    () => ({
      conn,
      error,
      me,
      nick,
      setNick,
      identity,
      ready: conn === "ok" && !!identity,
      canWrite: !!me && me.role !== "reader",
      items,
      byKey,
      openCount: items.filter((a) => a.status === "open").length,
      connect,
      disconnect,
      reload,
      add,
      setStatus,
      remove,
    }),
    [conn, error, me, nick, setNick, identity, items, byKey, connect, disconnect, reload, add, setStatus, remove],
  );
  return <AnnContext.Provider value={value}>{children}</AnnContext.Provider>;
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
