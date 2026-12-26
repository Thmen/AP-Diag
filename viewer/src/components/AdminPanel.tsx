import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { fmtTime } from "../annotations";
import { api, ApiError, copyText, fetchMe, ROLE_LABEL, storedToken, storeToken, TOKEN_EVENT, type Me, type Role } from "../auth";
import { fmtNum, Segmented, useInterval } from "./charts";
import { InfoTip } from "./InfoTip";

/** Admin panel (viewer/ADMIN_PANEL_DESIGN.md §6): `#/admin/<page>`, needs an admin token. Talks to /api/admin (server/admin.ts). */

const PAGES = [
  { key: "overview", label: "概览" },
  { key: "tokens", label: "口令" },
  { key: "groups", label: "群组" },
  { key: "banner", label: "公告" },
  { key: "backups", label: "备份" },
  { key: "ops", label: "运维与日志" },
  { key: "versions", label: "版本" },
  { key: "events", label: "操作记录" },
] as const;
type Page = (typeof PAGES)[number]["key"];
const ROLES: Role[] = ["reader", "annotator", "admin"];

// --------------------------------------------------------------------------- server shapes

interface Group {
  id: number;
  name: string;
  note: string | null;
  createdAt: string;
  tokens: number;
  activeTokens: number;
}
interface Token {
  id: number;
  groupId: number;
  group: string;
  holder: string | null;
  role: Role;
  label: string;
  prefix: string;
  dailyChars: number | null;
  ratePerMin: number | null;
  expiresAt: string | null;
  disabledAt: string | null;
  createdAt: string;
  createdBy: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  state: "active" | "expired" | "revoked";
}
interface Banner {
  text: string;
  level: "info" | "warn";
  startsAt: string | null;
  endsAt: string | null;
  auto?: string;
}
interface Backup {
  id: string;
  at: string;
  reason: "manual" | "daily" | "pre-upgrade" | "pre-restore";
  actor: string;
  version: string;
  files: { db: "annotations" | "access" | "kb"; size: number }[];
  size: number;
}
interface Schedule {
  enabled: boolean;
  hour: number;
  keepDays: number;
  keepUpgrade: number;
}
interface Deploy {
  version: string;
  commit: string;
  dirty: boolean;
  deployRepo: boolean;
}
interface UpgradeState {
  job: { id: string; target: string; from: string; actor: string; startedAt: string; banner: boolean } | null;
  state: { status?: string; step?: string; exit?: string; at?: string; note?: string };
  running: boolean;
  log: string[];
  current: Deploy;
}

// --------------------------------------------------------------------------- helpers

const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);
const fmtDur = (s: number) => (s < 3600 ? `${Math.floor(s / 60)} 分钟` : s < 86400 ? `${Math.floor(s / 3600)} 小时 ${Math.floor((s % 3600) / 60)} 分` : `${Math.floor(s / 86400)} 天 ${Math.floor((s % 86400) / 3600)} 小时`);
const when = (iso: string | null | undefined) => (iso ? fmtTime(iso) : "—");
/** ISO → value for <input type="datetime-local"> (local time). */
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState("");
  const reload = useCallback(() => {
    fn().then(
      (d) => {
        setData(d);
        setErr("");
      },
      (e) => setErr(errText(e)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { data, err, reload, setData };
}

function Card({ title, right, children, className = "" }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`sc ${className}`}>
      {(title || right) && (
        <div className="sc-head">
          {title && <h3>{title}</h3>}
          {right && <div className="sc-right">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

function Note({ kind = "info", children }: { kind?: "info" | "err" | "ok"; children: ReactNode }) {
  return <div className={`st-note${kind === "err" ? " err" : kind === "ok" ? " ok" : ""}`}>{children}</div>;
}

function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="adm-kpi">
      <div className="adm-kpi-label">{label}</div>
      <div className="adm-kpi-value">{value}</div>
      {sub && <div className="adm-kpi-sub muted">{sub}</div>}
    </div>
  );
}

// --------------------------------------------------------------------------- shell

function pageFromHash(): Page {
  const m = /^#\/admin\/?([a-z]*)/.exec(location.hash);
  return (PAGES.find((p) => p.key === m?.[1])?.key ?? "overview") as Page;
}

export default function AdminPanel() {
  const [me, setMe] = useState<Me | null>(null);
  const [checking, setChecking] = useState(true);
  const [page, setPage] = useState<Page>(pageFromHash);

  const check = useCallback(async () => {
    const t = storedToken();
    if (!t) {
      setMe(null);
      setChecking(false);
      return;
    }
    try {
      setMe(await fetchMe(t));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) storeToken(null);
      setMe(null);
    }
    setChecking(false);
  }, []);
  useEffect(() => {
    void check();
    addEventListener(TOKEN_EVENT, check);
    return () => removeEventListener(TOKEN_EVENT, check);
  }, [check]);
  useEffect(() => {
    const on = () => setPage(pageFromHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  useEffect(() => {
    document.title = "规范阅读器 · 管理";
  }, []);

  const go = (p: Page) => {
    location.hash = `#/admin/${p}`;
  };

  const signedIn = !!me && me.role === "admin";
  return (
    <div className={`st adm${signedIn ? "" : " adm-gate"}`}>
      {!signedIn ? (
        <div className="adm-modal" role="dialog" aria-modal="true" aria-labelledby="adm-modal-title">
          <a className="adm-modal-x" href="#/" title="返回阅读" aria-label="返回阅读">
            ×
          </a>
          <div className="adm-modal-head">
            <div className="st-logo" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22">
                <path d="M12 2.5 20 6v6c0 4.6-3.3 8.3-8 9.5-4.7-1.2-8-4.9-8-9.5V6Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                <path d="m8.5 12 2.5 2.5 4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="adm-modal-title">
              <h1 id="adm-modal-title">规范阅读器 · 管理</h1>
              <p className="muted">管理员登录</p>
            </div>
          </div>
          {checking ? <div className="muted adm-modal-wait">正在验证口令…</div> : <SignIn me={me} />}
        </div>
      ) : (
        <div className="st-wrap">
          <header className="st-head">
            <div className="st-logo" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22">
                <path d="M12 2.5 20 6v6c0 4.6-3.3 8.3-8 9.5-4.7-1.2-8-4.9-8-9.5V6Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                <path d="m8.5 12 2.5 2.5 4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="st-title">
              <h1>规范阅读器 · 管理</h1>
              <div className="muted adm-who">
                {me.holder ?? me.label}（{me.group}）· {me.roleName}
              </div>
            </div>
            <div className="st-head-right">
              <button className="adm-btn" onClick={() => storeToken(null)}>
                退出
              </button>
              <a className="st-close adm-back" href="#/" title="返回阅读">
                ×
              </a>
            </div>
          </header>
          <nav className="adm-nav">
            <Segmented options={[...PAGES]} value={page} onChange={(k) => go(k as Page)} />
          </nav>
          {page === "overview" && <Overview go={go} />}
          {page === "tokens" && <Tokens me={me} />}
          {page === "groups" && <Groups />}
          {page === "banner" && <BannerPage />}
          {page === "backups" && <Backups />}
          {page === "ops" && <Ops />}
          {page === "versions" && <Versions />}
          {page === "events" && <Events />}
        </div>
      )}
    </div>
  );
}

function SignIn({ me }: { me: Me | null }) {
  const [token, setToken] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = token.trim();
    if (!t) return;
    setBusy(true);
    setErr("");
    try {
      const who = await fetchMe(t);
      if (who.role !== "admin") setErr(`这是「${who.roleName}」口令，管理面板需要管理员口令`);
      else storeToken(t);
    } catch (e) {
      setErr(errText(e));
    }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="adm-signin">
      {me && <Note>当前浏览器保存的是「{me.roleName}」口令（{me.label}），没有管理权限。用管理员口令登录会替换它。</Note>}
      <div className="adm-field">
        <div className="adm-field-label">
          <label htmlFor="adm-token">管理员口令</label>
          <InfoTip
            align="end"
            wide
            text="首次部署时，初始管理员口令写在服务器的 viewer/data/admin-token.txt。所有管理员口令都丢失时，在部署目录执行 ./start.sh admin-token 重新签发。"
          />
        </div>
        <input
          id="adm-token"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="ivw_…"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          autoFocus
        />
      </div>
      {err && <div className="adm-err">{err}</div>}
      <button className="adm-btn primary adm-submit" disabled={busy || !token.trim()}>
        {busy ? "正在验证…" : "登录"}
      </button>
    </form>
  );
}

// --------------------------------------------------------------------------- overview

interface OverviewData {
  me: Me;
  deploy: Deploy;
  startedAt: string;
  uptimeSec: number;
  kb: { managed: boolean; pid: number | null; port: number; summary: { mcp: { calls: number; today: number }; rest: { calls: number; today: number } } | null };
  tokens: { active: number; byRole: Record<Role, number>; shared: number };
  groups: number;
  annotations: { open: number; total: number };
  lastBackup: Backup | null;
  banner: Banner | null;
  upgrade: { running: boolean; state: UpgradeState["state"]; job: UpgradeState["job"] };
  pending: { level: "warn" | "info"; text: string }[];
}

function Overview({ go }: { go: (p: Page) => void }) {
  const { data, err, reload } = useLoad(() => api<OverviewData>("/api/admin/overview"), []);
  useInterval(reload, 30_000);
  if (err) return <Note kind="err">{err}</Note>;
  if (!data) return <div className="muted">加载中…</div>;
  const kbToday = data.kb.summary ? data.kb.summary.mcp.today + data.kb.summary.rest.today : 0;
  return (
    <>
      {data.pending.map((p, i) => (
        <Note key={i} kind={p.level === "warn" ? "err" : "info"}>
          {p.text}
          {p.text.includes("admin-token.txt") && (
            <button
              className="adm-btn small"
              onClick={async () => {
                if (!confirm("确认已把初始管理员口令保存到别处？删除后服务器上不再留存明文。")) return;
                await api("/api/admin/admin-token-file", { method: "DELETE" });
                reload();
              }}
            >
              删除该文件
            </button>
          )}
        </Note>
      ))}
      <div className="adm-kpis">
        <Kpi label="版本" value={data.deploy.version} sub={`${data.deploy.commit}${data.deploy.dirty ? " · 含未提交改动" : ""}`} />
        <Kpi label="运行时长" value={fmtDur(data.uptimeSec)} sub={`自 ${when(data.startedAt)}`} />
        <Kpi label="查询服务" value={data.kb.managed ? "运行中" : "未由本进程管理"} sub={`今日调用 ${fmtNum(kbToday)} 次`} />
        <Kpi label="有效口令" value={fmtNum(data.tokens.active)} sub={`${ROLES.map((r) => `${ROLE_LABEL[r]} ${data.tokens.byRole[r]}`).join(" · ")} · 共用 ${data.tokens.shared}`} />
        <Kpi label="群组" value={fmtNum(data.groups)} />
        <Kpi label="批注" value={`${fmtNum(data.annotations.open)} 待处理`} sub={`共 ${fmtNum(data.annotations.total)} 条`} />
        <Kpi label="最近备份" value={data.lastBackup ? when(data.lastBackup.at) : "无"} sub={data.lastBackup ? `${REASON[data.lastBackup.reason]} · ${fmtBytes(data.lastBackup.size)}` : undefined} />
        <Kpi label="公告" value={data.banner ? "显示中" : "无"} sub={data.banner?.text.slice(0, 24)} />
      </div>
      <div className="adm-links">
        <button className="adm-btn" onClick={() => go("tokens")}>
          签发口令
        </button>
        <button className="adm-btn" onClick={() => go("backups")}>
          立即备份
        </button>
        <button className="adm-btn" onClick={() => go("versions")}>
          检查新版本
        </button>
        <button className="adm-btn" onClick={() => go("ops")}>
          查看日志
        </button>
      </div>
      {data.upgrade.running && <Note>正在升级到 {data.upgrade.job?.target}（{data.upgrade.state.step}），详见“版本”页。</Note>}
    </>
  );
}

// --------------------------------------------------------------------------- tokens

/** MCP clients the panel writes a snippet for, in the order the tabs are shown. */
const MCP_CLIENTS: { key: McpClient; label: string }[] = [
  { key: "opencode", label: "OpenCode" },
  { key: "cursor", label: "Cursor" },
  { key: "grok", label: "Grok Build" },
  { key: "claude", label: "Claude" },
  { key: "codex", label: "Codex" },
];
type McpClient = "opencode" | "cursor" | "grok" | "claude" | "codex";

/** One token as five client configs: same server and header, each client's own file and field names. */
function mcpSnippet(client: McpClient, url: string, secret: string): { file: string; code: string; hint?: string } {
  const auth = `Bearer ${secret}`;
  switch (client) {
    case "opencode":
      return {
        file: "opencode.json（项目根目录）或 ~/.config/opencode/opencode.json",
        code: JSON.stringify({ $schema: "https://opencode.ai/config.json", mcp: { servers: { "iso-kb": { type: "remote", url, oauth: false, headers: { Authorization: auth } } } } }, null, 2),
        hint: "远程服务器默认走 OAuth；这里用口令头，所以 oauth 设为 false。",
      };
    case "cursor":
      return {
        file: ".cursor/mcp.json（项目）或 ~/.cursor/mcp.json（全局）",
        code: JSON.stringify({ mcpServers: { "iso-kb": { url, headers: { Authorization: auth } } } }, null, 2),
      };
    case "grok":
      return {
        file: "~/.grok/config.toml（或项目 .grok/config.toml）",
        code: `[mcp_servers.iso-kb]\nurl = "${url}"\nheaders = { Authorization = "${auth}" }`,
        hint: `也可以直接执行：grok mcp add --transport http iso-kb ${url} --header "Authorization: ${auth}"`,
      };
    case "claude":
      return {
        file: ".mcp.json（项目）或 ~/.claude.json（全局）",
        code: JSON.stringify({ mcpServers: { "iso-kb": { type: "http", url, headers: { Authorization: auth } } } }, null, 2),
        hint: `也可以直接执行：claude mcp add --transport http iso-kb ${url} --header "Authorization: ${auth}"`,
      };
    case "codex":
      return {
        file: "~/.codex/config.toml",
        code: `[mcp_servers.iso-kb]\nurl = "${url}"\nhttp_headers = { Authorization = "${auth}" }`,
        hint: "较旧的 Codex 版本要在配置顶部加 experimental_use_rmcp_client = true 才能连 Streamable HTTP。",
      };
  }
}

function SecretBox({ secret, token, onDone }: { secret: string; token: Token; onDone: () => void }) {
  const [copied, setCopied] = useState("");
  const [client, setClient] = useState<McpClient>("opencode");
  const snippet = mcpSnippet(client, `${location.origin}/mcp`, secret);
  const clientLabel = MCP_CLIENTS.find((c) => c.key === client)?.label ?? client;
  const copy = async (what: string, text: string) => setCopied((await copyText(text)) ? what : "复制失败，请手动选择");
  return (
    <Card title={`口令已生成：${token.label}`} className="adm-secret">
      <Note kind="err">明文只显示这一次，关掉后无法再查看。丢了只能轮换（旧口令立即失效）。</Note>
      <div className="adm-secret-row">
        <code className="adm-secret-code">{secret}</code>
        <button className="adm-btn primary" onClick={() => copy("口令", secret)}>
          复制口令
        </button>
      </div>
      <details open>
        <summary>MCP 客户端配置</summary>
        <div className="adm-mcp">
          <div className="adm-mcp-tabs" role="tablist" aria-label="MCP 客户端">
            {MCP_CLIENTS.map((c) => (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={c.key === client}
                className={c.key === client ? "on" : ""}
                onClick={() => setClient(c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="muted adm-mcp-file">
            写入 <code>{snippet.file}</code>
            {snippet.hint && <InfoTip align="start" wide text={snippet.hint} />}
          </div>
          <pre className="adm-pre">{snippet.code}</pre>
          <button className="adm-btn small" onClick={() => copy(`${clientLabel} 的 MCP 配置`, snippet.code)}>
            复制配置
          </button>
        </div>
      </details>
      <div className="muted adm-help">
        {token.holder ? `个人口令，批注署名为“${token.holder}”。` : `群组「${token.group}」共用口令，批注时需填昵称。`}
        <InfoTip
          align="start"
          wide
          text={`${token.holder ? `个人口令以持有人姓名署名：${token.holder}。` : `群组共用口令在写批注时填昵称，署名为“昵称（${token.group}）”。`}角色是「${ROLE_LABEL[token.role]}」。`}
        />
      </div>
      <div className="adm-row">
        {copied && <span className="muted">已复制{copied}</span>}
        <button className="adm-btn" onClick={onDone}>
          我已保存，关闭
        </button>
      </div>
    </Card>
  );
}

interface TokenForm {
  groupId: string;
  kind: "personal" | "shared";
  holder: string;
  label: string;
  role: Role;
  expiresAt: string;
  dailyChars: string;
  ratePerMin: string;
}
const EMPTY_FORM: TokenForm = { groupId: "", kind: "personal", holder: "", label: "", role: "annotator", expiresAt: "", dailyChars: "", ratePerMin: "" };

function TokenFields({ f, set, groups, defaults, editing }: { f: TokenForm; set: (p: Partial<TokenForm>) => void; groups: Group[]; defaults: { dailyChars: number; ratePerMin: number }; editing: boolean }) {
  return (
    <div className="adm-grid">
      <label>
        <span>群组</span>
        <select value={f.groupId} onChange={(e) => set({ groupId: e.target.value })}>
          <option value="">选择群组…</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>类型</span>
        <select value={f.kind} onChange={(e) => set({ kind: e.target.value as TokenForm["kind"] })}>
          <option value="personal">个人（署名为持有人）</option>
          <option value="shared">群组共用（署名“昵称（群组）”）</option>
        </select>
      </label>
      {f.kind === "personal" && (
        <label>
          <span>持有人</span>
          <input value={f.holder} maxLength={40} placeholder="姓名" onChange={(e) => set({ holder: e.target.value })} />
        </label>
      )}
      <label>
        <span>名称{editing ? "" : "（可选）"}</span>
        <input value={f.label} maxLength={40} placeholder={f.kind === "personal" ? "默认同持有人" : "默认“群组名共用”"} onChange={(e) => set({ label: e.target.value })} />
      </label>
      <label>
        <span>角色</span>
        <select value={f.role} onChange={(e) => set({ role: e.target.value as Role })}>
          <option value="reader">读者：查询服务、查看批注</option>
          <option value="annotator">批注者：另可写批注</option>
          <option value="admin">管理员：全部，含管理面板</option>
        </select>
      </label>
      <label>
        <span>过期时间（可选）</span>
        <input type="datetime-local" value={f.expiresAt} onChange={(e) => set({ expiresAt: e.target.value })} />
      </label>
      <label>
        <span>查询每日字符配额</span>
        <input inputMode="numeric" value={f.dailyChars} placeholder={`默认 ${fmtNum(defaults.dailyChars)}`} onChange={(e) => set({ dailyChars: e.target.value.replace(/\D/g, "") })} />
      </label>
      <label>
        <span>查询每分钟请求数</span>
        <input inputMode="numeric" value={f.ratePerMin} placeholder={`默认 ${defaults.ratePerMin}`} onChange={(e) => set({ ratePerMin: e.target.value.replace(/\D/g, "") })} />
      </label>
    </div>
  );
}

const STATE_LABEL: Record<Token["state"], string> = { active: "有效", expired: "已过期", revoked: "已吊销" };

function Tokens({ me }: { me: Me }) {
  const tokens = useLoad(() => api<{ tokens: Token[]; defaults: { dailyChars: number; ratePerMin: number } }>("/api/admin/tokens"), []);
  const groups = useLoad(() => api<{ groups: Group[] }>("/api/admin/groups"), []);
  const [issuing, setIssuing] = useState(false);
  const [form, setForm] = useState<TokenForm>(EMPTY_FORM);
  const [secret, setSecret] = useState<{ secret: string; token: Token } | null>(null);
  const [editing, setEditing] = useState<{ id: number; f: TokenForm } | null>(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState({ group: "", state: "active", q: "" });
  const defaults = tokens.data?.defaults ?? { dailyChars: 2_000_000, ratePerMin: 240 };
  const gl = groups.data?.groups ?? [];

  const body = (f: TokenForm) => ({
    groupId: Number(f.groupId),
    role: f.role,
    holder: f.kind === "personal" ? f.holder.trim() || null : null,
    label: f.label.trim() || undefined,
    expiresAt: fromLocalInput(f.expiresAt),
    dailyChars: f.dailyChars ? Number(f.dailyChars) : null,
    ratePerMin: f.ratePerMin ? Number(f.ratePerMin) : null,
  });

  const issue = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.groupId) return setErr("请选择群组");
    if (form.kind === "personal" && !form.holder.trim()) return setErr("个人口令需要填写持有人");
    try {
      setSecret(await api<{ secret: string; token: Token }>("/api/admin/tokens", { method: "POST", body: body(form) }));
      setIssuing(false);
      setForm(EMPTY_FORM);
      setErr("");
      tokens.reload();
    } catch (e) {
      setErr(errText(e));
    }
  };

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setErr("");
      tokens.reload();
    } catch (e) {
      setErr(errText(e));
    }
  };

  const startEdit = (t: Token) =>
    setEditing({
      id: t.id,
      f: {
        groupId: String(t.groupId),
        kind: t.holder ? "personal" : "shared",
        holder: t.holder ?? "",
        label: t.label,
        role: t.role,
        expiresAt: toLocalInput(t.expiresAt),
        dailyChars: t.dailyChars ? String(t.dailyChars) : "",
        ratePerMin: t.ratePerMin ? String(t.ratePerMin) : "",
      },
    });

  const shown = useMemo(() => {
    const q = filter.q.trim().toLowerCase();
    return (tokens.data?.tokens ?? []).filter(
      (t) =>
        (!filter.group || String(t.groupId) === filter.group) &&
        (filter.state === "all" || t.state === filter.state) &&
        (!q || `${t.label} ${t.holder ?? ""} ${t.group} ${t.prefix} ${t.lastUsedIp ?? ""}`.toLowerCase().includes(q)),
    );
  }, [tokens.data, filter]);

  return (
    <>
      {secret && <SecretBox secret={secret.secret} token={secret.token} onDone={() => setSecret(null)} />}
      {(tokens.err || groups.err || err) && <Note kind="err">{tokens.err || groups.err || err}</Note>}
      {issuing ? (
        <Card title="签发口令">
          {gl.length === 0 ? (
            <Note>还没有群组。先到“群组”页建一个（例如按团队或外协单位划分）。</Note>
          ) : (
            <form onSubmit={issue}>
              <TokenFields f={form} set={(p) => setForm({ ...form, ...p })} groups={gl} defaults={defaults} editing={false} />
              <div className="adm-row">
                <button className="adm-btn primary">签发</button>
                <button type="button" className="adm-btn" onClick={() => setIssuing(false)}>
                  取消
                </button>
              </div>
            </form>
          )}
        </Card>
      ) : (
        <div className="adm-row">
          <button className="adm-btn primary" onClick={() => setIssuing(true)}>
            签发口令
          </button>
        </div>
      )}
      <Card
        title="口令"
        right={
          <div className="adm-filters">
            <select value={filter.group} onChange={(e) => setFilter({ ...filter, group: e.target.value })}>
              <option value="">全部群组</option>
              {gl.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <select value={filter.state} onChange={(e) => setFilter({ ...filter, state: e.target.value })}>
              <option value="active">有效</option>
              <option value="expired">已过期</option>
              <option value="revoked">已吊销</option>
              <option value="all">全部</option>
            </select>
            <input className="recent-filter" placeholder="按名称、持有人、前缀、IP 筛选" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
          </div>
        }
      >
        {!tokens.data ? (
          <div className="muted">加载中…</div>
        ) : shown.length === 0 ? (
          <div className="rank-empty">没有符合条件的口令</div>
        ) : (
          <div className="tb-wrap">
            <table className="tb adm-tb">
              <thead>
                <tr>
                  <th>名称</th>
                  <th>群组</th>
                  <th>类型</th>
                  <th>角色</th>
                  <th>前缀</th>
                  <th className="r">查询配额</th>
                  <th>过期</th>
                  <th>最后使用</th>
                  <th>状态</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((t) =>
                  editing?.id === t.id ? (
                    <tr key={t.id} className="adm-editing">
                      <td colSpan={10}>
                        <TokenFields f={editing.f} set={(p) => setEditing({ id: t.id, f: { ...editing.f, ...p } })} groups={gl} defaults={defaults} editing />
                        <div className="adm-row">
                          <button
                            className="adm-btn primary"
                            onClick={() =>
                              act(async () => {
                                const b = body(editing.f);
                                await api(`/api/admin/tokens/${t.id}`, { method: "PATCH", body: { ...b, label: editing.f.label.trim() || t.label } });
                                setEditing(null);
                              })
                            }
                          >
                            保存
                          </button>
                          <button className="adm-btn" onClick={() => setEditing(null)}>
                            取消
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr key={t.id} className={t.state !== "active" ? "adm-dim" : ""}>
                      <td className="b">
                        {t.label}
                        {t.id === me.tokenId && <span className="badge page">当前</span>}
                      </td>
                      <td className="nowrap">{t.group}</td>
                      <td className="nowrap">{t.holder ? `个人 · ${t.holder}` : "共用"}</td>
                      <td>
                        <span className={`badge role-${t.role}`}>{ROLE_LABEL[t.role]}</span>
                      </td>
                      <td className="mono muted">{t.prefix}…</td>
                      <td className="r muted" title="每日字符 / 每分钟请求">
                        {t.dailyChars ? fmtNum(t.dailyChars) : "默认"} / {t.ratePerMin ?? "默认"}
                      </td>
                      <td className="nowrap muted">{t.expiresAt ? when(t.expiresAt) : "不过期"}</td>
                      <td className="nowrap muted" title={t.createdBy ? `由 ${t.createdBy} 于 ${when(t.createdAt)} 签发` : `签发于 ${when(t.createdAt)}`}>
                        {t.lastUsedAt ? `${when(t.lastUsedAt)} · ${t.lastUsedIp}` : "从未使用"}
                      </td>
                      <td className={t.state === "active" ? "" : "warn"}>{STATE_LABEL[t.state]}</td>
                      <td className="nowrap adm-ops">
                        {t.state !== "revoked" && (
                          <>
                            <button className="link" onClick={() => startEdit(t)}>
                              编辑
                            </button>
                            <button
                              className="link"
                              onClick={() =>
                                confirm(`轮换「${t.label}」？旧口令立即失效，需要把新口令重新发给使用者。`) &&
                                act(async () => setSecret(await api<{ secret: string; token: Token }>(`/api/admin/tokens/${t.id}/rotate`, { method: "POST" })))
                              }
                            >
                              轮换
                            </button>
                            <button
                              className="link danger"
                              onClick={() => confirm(`吊销「${t.label}」？立即失效且不能恢复。`) && act(() => api(`/api/admin/tokens/${t.id}/revoke`, { method: "POST" }))}
                            >
                              吊销
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

// --------------------------------------------------------------------------- groups

function Groups() {
  const { data, err, reload } = useLoad(() => api<{ groups: Group[]; usage: Record<number, { calls: number; chars: number }> }>("/api/admin/groups"), []);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [edit, setEdit] = useState<{ id: number; name: string; note: string } | null>(null);
  const [msg, setMsg] = useState("");
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setMsg("");
      reload();
    } catch (e) {
      setMsg(errText(e));
    }
  };
  return (
    <>
      {(err || msg) && <Note kind="err">{err || msg}</Note>}
      <Card title="新建群组">
        <form
          className="adm-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void act(async () => {
              await api("/api/admin/groups", { method: "POST", body: { name, note } });
              setName("");
              setNote("");
            });
          }}
        >
          <label>
            <span>群组名</span>
            <input value={name} maxLength={40} placeholder="如：UDS 组、外协-某公司" onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="grow">
            <span>备注（可选）</span>
            <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button className="adm-btn primary" disabled={!name.trim()}>
            新建
          </button>
        </form>
      </Card>
      <Card title="群组" right={<span className="muted">查询用量为近 30 天</span>}>
        {!data ? (
          <div className="muted">加载中…</div>
        ) : data.groups.length === 0 ? (
          <div className="rank-empty">还没有群组</div>
        ) : (
          <div className="tb-wrap">
            <table className="tb adm-tb">
              <thead>
                <tr>
                  <th>群组</th>
                  <th>备注</th>
                  <th className="r">有效 / 全部口令</th>
                  <th className="r">查询调用</th>
                  <th className="r">返回字符</th>
                  <th>创建</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.groups.map((g) =>
                  edit?.id === g.id ? (
                    <tr key={g.id} className="adm-editing">
                      <td>
                        <input value={edit.name} maxLength={40} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                      </td>
                      <td colSpan={4}>
                        <input className="wide" value={edit.note} maxLength={200} onChange={(e) => setEdit({ ...edit, note: e.target.value })} />
                      </td>
                      <td colSpan={2} className="nowrap">
                        <button
                          className="adm-btn primary small"
                          onClick={() =>
                            act(async () => {
                              await api(`/api/admin/groups/${g.id}`, { method: "PATCH", body: { name: edit.name, note: edit.note } });
                              setEdit(null);
                            })
                          }
                        >
                          保存
                        </button>
                        <button className="adm-btn small" onClick={() => setEdit(null)}>
                          取消
                        </button>
                      </td>
                    </tr>
                  ) : (
                    <tr key={g.id}>
                      <td className="b">{g.name}</td>
                      <td className="muted">{g.note}</td>
                      <td className="r">
                        {g.activeTokens} / {g.tokens}
                      </td>
                      <td className="r">{fmtNum(data.usage[g.id]?.calls ?? 0)}</td>
                      <td className="r muted">{fmtNum(data.usage[g.id]?.chars ?? 0)}</td>
                      <td className="muted nowrap">{when(g.createdAt)}</td>
                      <td className="nowrap adm-ops">
                        <button className="link" onClick={() => setEdit({ id: g.id, name: g.name, note: g.note ?? "" })}>
                          编辑
                        </button>
                        <button
                          className="link danger"
                          onClick={() => confirm(`删除群组「${g.name}」？（只有没有有效口令的群组能删除）`) && act(() => api(`/api/admin/groups/${g.id}`, { method: "DELETE" }))}
                        >
                          删除
                        </button>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

// --------------------------------------------------------------------------- banner

function BannerPage() {
  const { data, err, reload } = useLoad(() => api<{ banner: Banner | null; active: Banner | null }>("/api/admin/banner"), []);
  const [f, setF] = useState({ text: "", level: "info" as Banner["level"], startsAt: "", endsAt: "" });
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  useEffect(() => {
    if (data?.banner) setF({ text: data.banner.text, level: data.banner.level, startsAt: toLocalInput(data.banner.startsAt), endsAt: toLocalInput(data.banner.endsAt) });
  }, [data]);
  const save = async (clear: boolean) => {
    try {
      await api("/api/admin/banner", { method: "PUT", body: clear ? { text: null } : { text: f.text, level: f.level, startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt) } });
      if (clear) setF({ text: "", level: "info", startsAt: "", endsAt: "" });
      setMsg({ kind: "ok", text: clear ? "公告已撤下" : "已保存" });
      reload();
    } catch (e) {
      setMsg({ kind: "err", text: errText(e) });
    }
  };
  return (
    <>
      {err && <Note kind="err">{err}</Note>}
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      <Card title="公告横幅" right={<span className="muted">{data?.active ? "当前正在显示" : data?.banner ? "已设置，但不在显示时间内" : "当前没有公告"}</span>}>
        <div className="adm-grid">
          <label className="span2">
            <span>内容（最多 200 字，纯文本）</span>
            <textarea rows={2} maxLength={200} value={f.text} placeholder="例如：今晚 20:00 升级，约 2 分钟不可用" onChange={(e) => setF({ ...f, text: e.target.value })} />
          </label>
          <label>
            <span>级别</span>
            <select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value as Banner["level"] })}>
              <option value="info">信息</option>
              <option value="warn">警告</option>
            </select>
          </label>
          <label>
            <span>开始时间（可选）</span>
            <input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} />
          </label>
          <label>
            <span>结束时间（可选）</span>
            <input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} />
          </label>
        </div>
        {f.text.trim() && (
          <div className={`banner preview ${f.level}`}>
            <span>{f.text}</span>
          </div>
        )}
        {data?.banner?.auto && <div className="muted adm-help">这条公告由升级流程发布，升级结束后会自动撤下。</div>}
        <div className="adm-row">
          <button className="adm-btn primary" disabled={!f.text.trim()} onClick={() => save(false)}>
            保存并发布
          </button>
          <button className="adm-btn" disabled={!data?.banner} onClick={() => save(true)}>
            撤下公告
          </button>
        </div>
      </Card>
    </>
  );
}

// --------------------------------------------------------------------------- backups

const REASON: Record<Backup["reason"], string> = { manual: "手动", daily: "定时", "pre-upgrade": "升级前", "pre-restore": "恢复前" };
const DB_LABEL: Record<Backup["files"][number]["db"], string> = { annotations: "批注与访问统计", access: "口令与公告", kb: "查询审计" };

function Backups() {
  const { data, err, reload } = useLoad(() => api<{ backups: Backup[]; schedule: Schedule; lastError: { at: string; message: string } | null; dir: string }>("/api/admin/backups"), []);
  const [sch, setSch] = useState<Schedule | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState<{ b: Backup; dbs: Set<string> } | null>(null);
  useEffect(() => {
    if (data) setSch(data.schedule);
  }, [data]);
  const act = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      setMsg({ kind: "ok", text: await fn() });
      reload();
    } catch (e) {
      setMsg({ kind: "err", text: errText(e) });
    }
    setBusy(false);
  };
  const download = async (b: Backup) => {
    const res = await fetch(`/api/admin/backups/${b.id}/download`, { headers: { Authorization: `Bearer ${storedToken()}` } });
    if (!res.ok) return setMsg({ kind: "err", text: `下载失败（${res.status}）` });
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `viewer-backup-${b.id}.tar.gz`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <>
      {err && <Note kind="err">{err}</Note>}
      {data?.lastError && <Note kind="err">最近一次备份失败（{when(data.lastError.at)}）：{data.lastError.message}</Note>}
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      <div className="st-grid">
        <Card title="立即备份">
          <div className="muted adm-help">
            把三个数据库各做一份一致快照，服务不停。
            <InfoTip
              align="start"
              wide
              text={`批注与访问统计、口令与公告、查询审计各做一份一致快照，服务不停。备份放在服务器的 ${data?.dir ?? "viewer/data/backups"}。`}
            />
          </div>
          <button className="adm-btn primary" disabled={busy} onClick={() => act(async () => `已备份：${(await api<{ backup: Backup }>("/api/admin/backups", { method: "POST" })).backup.id}`)}>
            {busy ? "处理中…" : "立即备份"}
          </button>
        </Card>
        <Card title="定时备份与保留">
          {sch && (
            <>
              <div className="adm-grid">
                <label className="check">
                  <input type="checkbox" checked={sch.enabled} onChange={(e) => setSch({ ...sch, enabled: e.target.checked })} />
                  <span>每天自动备份</span>
                </label>
                <label>
                  <span>时间（北京时间）</span>
                  <select value={sch.hour} onChange={(e) => setSch({ ...sch, hour: Number(e.target.value) })}>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {h}:00
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>保留天数</span>
                  <input inputMode="numeric" value={sch.keepDays} onChange={(e) => setSch({ ...sch, keepDays: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                </label>
                <label>
                  <span>升级前备份另保留份数</span>
                  <input inputMode="numeric" value={sch.keepUpgrade} onChange={(e) => setSch({ ...sch, keepUpgrade: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
                </label>
              </div>
              <button className="adm-btn" onClick={() => act(async () => (await api("/api/admin/backups/schedule", { method: "PUT", body: sch }), "已保存备份计划"))}>
                保存
              </button>
            </>
          )}
        </Card>
      </div>
      {restoring && (
        <Card title={`从 ${restoring.b.id} 恢复`} className="adm-danger">
          <Note kind="err">
            所选数据库会被替换成这份备份的内容，备份之后的变化（新批注、新签发的口令等）会丢失。恢复前会自动再备份一次当前状态，可以用它撤销这次恢复。管理操作记录不会被回退。
          </Note>
          <div className="adm-checks">
            {restoring.b.files.map((f) => (
              <label key={f.db} className="check">
                <input
                  type="checkbox"
                  checked={restoring.dbs.has(f.db)}
                  onChange={(e) => {
                    const dbs = new Set(restoring.dbs);
                    if (e.target.checked) dbs.add(f.db);
                    else dbs.delete(f.db);
                    setRestoring({ ...restoring, dbs });
                  }}
                />
                <span>
                  {DB_LABEL[f.db]}（{fmtBytes(f.size)}）
                </span>
              </label>
            ))}
          </div>
          <div className="adm-row">
            <button
              className="adm-btn danger"
              disabled={busy || restoring.dbs.size === 0}
              onClick={() =>
                act(async () => {
                  const r = await api<{ safety: Backup }>(`/api/admin/backups/${restoring.b.id}/restore`, { method: "POST", body: { dbs: [...restoring.dbs] } });
                  setRestoring(null);
                  if (restoring.dbs.has("access")) setTimeout(() => dispatchEvent(new Event(TOKEN_EVENT)), 0);
                  return `已恢复。恢复前的状态已备份为 ${r.safety.id}。`;
                })
              }
            >
              确认恢复
            </button>
            <button className="adm-btn" onClick={() => setRestoring(null)}>
              取消
            </button>
          </div>
        </Card>
      )}
      <Card title="备份列表">
        {!data ? (
          <div className="muted">加载中…</div>
        ) : data.backups.length === 0 ? (
          <div className="rank-empty">还没有备份</div>
        ) : (
          <div className="tb-wrap">
            <table className="tb adm-tb">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>类型</th>
                  <th>操作者</th>
                  <th>版本</th>
                  <th>内容</th>
                  <th className="r">大小</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.backups.map((b) => (
                  <tr key={b.id}>
                    <td className="nowrap">{when(b.at)}</td>
                    <td>{REASON[b.reason]}</td>
                    <td className="muted">{b.actor}</td>
                    <td className="mono muted">{b.version}</td>
                    <td className="muted">{b.files.map((f) => DB_LABEL[f.db]).join("、")}</td>
                    <td className="r">{fmtBytes(b.size)}</td>
                    <td className="nowrap adm-ops">
                      <button className="link" onClick={() => void download(b)}>
                        下载
                      </button>
                      <button className="link" onClick={() => setRestoring({ b, dbs: new Set(b.files.filter((f) => f.db !== "kb").map((f) => f.db)) })}>
                        恢复
                      </button>
                      <button className="link danger" onClick={() => confirm(`删除备份 ${b.id}？`) && act(async () => (await api(`/api/admin/backups/${b.id}`, { method: "DELETE" }), "已删除"))}>
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

// --------------------------------------------------------------------------- ops

interface Status {
  deploy: Deploy;
  supervisor: "start.sh" | "systemd" | "none";
  host: string;
  platform: string;
  pid: number;
  startedAt: string;
  uptimeSec: number;
  memory: { rss: number; heapUsed: number };
  loadavg: number[];
  viewerPort: number;
  kb: { managed: boolean; pid: number | null; startedAt: string | null; port: number; health: { status?: string; specs?: Record<string, string> } | null };
  tools: { node: string; uv: string | null; python: string | null };
  dataDir: string;
  files: { name: string; size: number }[];
  disk: { free: number; total: number } | null;
}
interface Locks {
  viewer: { ip: string; lockedFor: number; recentFailures: number }[];
  kb: { locked?: { ip: string; lockedFor: number }[]; failing?: { ip: string; recentFailures: number }[]; busyTokens?: { tokenId: number; label: string; lastMinute: number }[]; error?: string };
}
const SUPERVISOR: Record<Status["supervisor"], string> = { "start.sh": "start.sh（无 systemd）", systemd: "systemd", none: "未托管（开发或手动启动）" };

function Ops() {
  const status = useLoad(() => api<Status>("/api/admin/status"), []);
  const locks = useLoad(() => api<Locks>("/api/admin/locks"), []);
  const [msg, setMsg] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [restarting, setRestarting] = useState<string | null>(null);
  useInterval(status.reload, restarting ? 2000 : 15_000);
  useInterval(locks.reload, 15_000);
  // A restart is over when the server answers with a new start time.
  useEffect(() => {
    if (restarting && status.data && status.data.startedAt !== restarting) {
      setRestarting(null);
      setMsg({ kind: "ok", text: "阅读器已重启。" });
    }
  }, [status.data, restarting]);
  const s = status.data;
  const restart = async (target: "kb" | "viewer") => {
    if (!confirm(target === "kb" ? "重启查询服务？期间 /kb 与 /mcp 约几秒不可用。" : "重启整个阅读器？页面和接口约 10～30 秒不可用。")) return;
    try {
      await api(`/api/admin/restart?target=${target}`, { method: "POST" });
      if (target === "viewer") {
        setRestarting(s?.startedAt ?? "");
        setMsg({ kind: "info", text: "已发出重启指令，等待阅读器恢复…" });
      } else {
        setMsg({ kind: "ok", text: "查询服务已重启。" });
        status.reload();
      }
    } catch (e) {
      setMsg({ kind: "err", text: errText(e) });
    }
  };
  const unlock = async (ip: string) => {
    try {
      await api("/api/admin/unlock", { method: "POST", body: { ip } });
      locks.reload();
    } catch (e) {
      setMsg({ kind: "err", text: errText(e) });
    }
  };
  const lockRows = [
    ...(locks.data?.viewer ?? []).map((x) => ({ where: "阅读器", ip: x.ip, lockedFor: x.lockedFor, fails: x.recentFailures })),
    ...(locks.data?.kb.locked ?? []).map((x) => ({ where: "查询服务", ip: x.ip, lockedFor: x.lockedFor, fails: 0 })),
    ...(locks.data?.kb.failing ?? []).map((x) => ({ where: "查询服务", ip: x.ip, lockedFor: 0, fails: x.recentFailures })),
  ];
  return (
    <>
      {msg && <Note kind={msg.kind === "info" ? "info" : msg.kind}>{msg.text}</Note>}
      {status.err && !restarting && <Note kind="err">{status.err}</Note>}
      {s && (
        <>
          <div className="adm-kpis">
            <Kpi label="版本" value={s.deploy.version} sub={s.deploy.commit} />
            <Kpi label="托管方式" value={SUPERVISOR[s.supervisor]} sub={`${s.host} · ${s.platform}`} />
            <Kpi label="阅读器进程" value={`PID ${s.pid}`} sub={`运行 ${fmtDur(s.uptimeSec)} · 端口 ${s.viewerPort}`} />
            <Kpi label="内存" value={fmtBytes(s.memory.rss)} sub={`堆 ${fmtBytes(s.memory.heapUsed)} · 负载 ${s.loadavg.map((x) => x.toFixed(2)).join(" ")}`} />
            <Kpi
              label="查询服务"
              value={s.kb.health ? "正常" : s.kb.managed ? "无响应" : "未运行"}
              sub={`127.0.0.1:${s.kb.port}${s.kb.pid ? ` · PID ${s.kb.pid}` : ""}${s.kb.startedAt ? ` · 自 ${when(s.kb.startedAt)}` : ""}`}
            />
            <Kpi label="工具" value={s.tools.node} sub={[s.tools.uv, s.tools.python].filter(Boolean).join(" · ")} />
            <Kpi label="磁盘剩余" value={s.disk ? fmtBytes(s.disk.free) : "—"} sub={s.disk ? `共 ${fmtBytes(s.disk.total)}` : undefined} />
            <Kpi label="数据目录" value={fmtBytes(s.files.reduce((a, f) => a + f.size, 0))} sub={s.dataDir} />
          </div>
          <div className="adm-row">
            <button className="adm-btn" onClick={() => restart("kb")} disabled={!s.kb.managed}>
              重启查询服务
            </button>
            <button className="adm-btn danger" onClick={() => restart("viewer")} disabled={s.supervisor === "none" || !!restarting}>
              {restarting ? "重启中…" : "重启阅读器"}
            </button>
            {s.supervisor === "none" && <span className="muted">阅读器未由 start.sh 或 systemd 托管，不能从这里重启</span>}
          </div>
          <div className="st-grid">
            <Card title="数据文件">
              <table className="tb">
                <tbody>
                  {s.files.map((f) => (
                    <tr key={f.name}>
                      <td className="mono">{f.name}</td>
                      <td className="r muted">{fmtBytes(f.size)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card title="口令错误与锁定" right={<span className="muted">10 分钟内错 8 次锁定该 IP 10 分钟</span>}>
              {locks.data?.kb.error && <div className="muted">查询服务：{locks.data.kb.error}</div>}
              {lockRows.length === 0 ? (
                <div className="rank-empty">没有被锁定或连续出错的 IP</div>
              ) : (
                <table className="tb">
                  <thead>
                    <tr>
                      <th>IP</th>
                      <th>位置</th>
                      <th>状态</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {lockRows.map((r, i) => (
                      <tr key={i}>
                        <td className="mono">{r.ip}</td>
                        <td className="muted">{r.where}</td>
                        <td className={r.lockedFor ? "warn" : "muted"}>{r.lockedFor ? `锁定中，剩 ${Math.ceil(r.lockedFor / 60)} 分钟` : `近 10 分钟错 ${r.fails} 次`}</td>
                        <td>
                          <button className="link" onClick={() => void unlock(r.ip)}>
                            解锁
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {!!locks.data?.kb.busyTokens?.length && (
                <div className="muted adm-help">
                  近 1 分钟查询最多的口令：{locks.data.kb.busyTokens.map((b) => `${b.label}（${b.lastMinute} 次）`).join("、")}
                </div>
              )}
            </Card>
          </div>
          <Logs supervisor={s.supervisor} />
        </>
      )}
    </>
  );
}

function Logs({ supervisor }: { supervisor: Status["supervisor"] }) {
  const [source, setSource] = useState<"viewer" | "upgrade" | "journal">(supervisor === "systemd" ? "journal" : "viewer");
  const [filter, setFilter] = useState("");
  const [q, setQ] = useState("");
  const [lines, setLines] = useState(500);
  const [auto, setAuto] = useState(false);
  const { data, err, reload } = useLoad(
    () => api<{ lines: string[]; note: string }>(`/api/admin/logs?source=${source}&filter=${filter}&lines=${lines}&q=${encodeURIComponent(q)}`),
    [source, filter, lines, q],
  );
  useInterval(() => auto && reload(), 5000);
  const sources = [
    { key: "viewer" as const, label: "阅读器日志" },
    { key: "upgrade" as const, label: "升级日志" },
    ...(supervisor === "systemd" ? [{ key: "journal" as const, label: "systemd 日志" }] : []),
  ];
  return (
    <Card
      title="日志"
      right={
        <div className="adm-filters">
          <Segmented options={sources} value={source} onChange={setSource} />
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">全部</option>
            <option value="error">错误与警告</option>
            <option value="kb">查询服务 [kb]</option>
          </select>
          <select value={lines} onChange={(e) => setLines(Number(e.target.value))}>
            {[200, 500, 2000, 5000].map((n) => (
              <option key={n} value={n}>
                最近 {n} 行
              </option>
            ))}
          </select>
          <input className="recent-filter" placeholder="关键字" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="check">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
            <span>自动刷新</span>
          </label>
          <button className="adm-btn small" onClick={reload}>
            刷新
          </button>
        </div>
      }
    >
      {err && <div className="adm-err">{err}</div>}
      {data?.note && <div className="muted adm-help">{data.note}</div>}
      <pre className="adm-pre adm-log">{data ? data.lines.join("\n") || "（没有匹配的行）" : "加载中…"}</pre>
    </Card>
  );
}

// --------------------------------------------------------------------------- versions

interface Versions {
  available: boolean;
  reason?: string;
  current: Deploy;
  head?: string;
  branch?: string | null;
  latest?: string | null;
  releases?: { tag: string; date: string; subject: string; current: boolean; latest: boolean }[];
  fetchError?: string | null;
}
const UP_STATUS: Record<string, string> = { running: "进行中", restarting: "正在重启", done: "已完成", failed: "失败" };
const UP_STEP: Record<string, string> = { start: "准备", fetch: "获取版本", checkout: "切换代码", build: "安装依赖与构建", restart: "重启", usage: "参数检查" };

function Versions() {
  const v = useLoad(() => api<Versions>("/api/admin/versions"), []);
  const [up, setUp] = useState<UpgradeState | null>(null);
  const [down, setDown] = useState(false);
  const [banner, setBanner] = useState(true);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const poll = useCallback(() => {
    api<UpgradeState>("/api/admin/upgrade").then(
      (d) => {
        setUp(d);
        setDown(false);
      },
      () => setDown(true),
    );
  }, []);
  useEffect(poll, [poll]);
  const active = !!up?.running || down;
  useInterval(poll, active ? 2000 : 30_000);
  const start = async (target: string) => {
    const what = target === "latest" ? "升级到最新版本（main）" : `切换到 ${target}`;
    if (!confirm(`${what}？会先自动备份，然后拉取代码、安装依赖、构建并重启阅读器，期间约 1～2 分钟不可用。`)) return;
    try {
      await api("/api/admin/upgrade", { method: "POST", body: { target, banner } });
      setMsg(null);
      poll();
    } catch (e) {
      setMsg({ kind: "err", text: errText(e) });
    }
  };
  const d = v.data;
  const st = up?.state ?? {};
  return (
    <>
      {v.err && <Note kind="err">{v.err}</Note>}
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      {d && !d.available && <Note>{d.reason}</Note>}
      {d?.fetchError && <Note kind="err">无法从 Gitee 获取最新版本，下面是本地已知的版本：{d.fetchError}</Note>}
      {(up?.job || down) && (
        <Card title="升级进度" right={up?.job && <span className="muted">由 {up.job.actor} 于 {when(up.job.startedAt)} 发起</span>}>
          {down ? (
            <Note>服务正在重启，等待恢复…</Note>
          ) : (
            up?.job && (
              <div className="adm-up">
                <b>
                  {up.job.from} → {up.job.target === "latest" ? "最新版本" : up.job.target}
                </b>
                <span className={`badge up-${st.status ?? "running"}`}>{UP_STATUS[st.status ?? "running"] ?? st.status}</span>
                {st.step && <span className="muted">步骤：{UP_STEP[st.step] ?? st.step}</span>}
                {st.note && <span className="warn">{st.note}</span>}
                {st.status === "done" && up.current.version !== up.job.from && (
                  <button className="adm-btn small primary" onClick={() => location.reload()}>
                    刷新页面加载新版本（当前 {up.current.version}）
                  </button>
                )}
              </div>
            )
          )}
          {!!up?.log.length && <pre className="adm-pre adm-log">{up.log.join("\n")}</pre>}
        </Card>
      )}
      {d && (
        <Card
          title="版本"
          right={
            <div className="adm-filters">
              <label className="check">
                <input type="checkbox" checked={banner} onChange={(e) => setBanner(e.target.checked)} />
                <span>升级时发布公告</span>
              </label>
              <button className="adm-btn small" onClick={v.reload}>
                刷新版本列表
              </button>
              {d.available && (
                <button className="adm-btn small primary" disabled={active} onClick={() => start("latest")}>
                  升级到最新
                </button>
              )}
            </div>
          }
        >
          <div className="muted adm-help">
            当前运行 <b>{d.current.version}</b>（来源 {d.current.commit}）
            {d.head && `；工作区 ${d.head}${d.branch ? `（分支 ${d.branch}）` : "（固定在某个版本）"}`}
            <InfoTip align="start" wide text="回退到 v2026.12.16 及更早的版本会回到共享令牌模式（没有管理面板）。" />
          </div>
          {d.releases && (
            <div className="tb-wrap">
              <table className="tb adm-tb">
                <thead>
                  <tr>
                    <th>版本</th>
                    <th>发布时间</th>
                    <th>说明</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {d.releases.map((r) => (
                    <tr key={r.tag} className={r.current ? "adm-current" : ""}>
                      <td className="mono b nowrap">
                        {r.tag}
                        {r.current && <span className="badge page">当前</span>}
                        {r.latest && <span className="badge mcp">最新</span>}
                      </td>
                      <td className="nowrap muted">{when(r.date)}</td>
                      <td className="muted">{r.subject}</td>
                      <td className="nowrap">
                        {!r.current && (
                          <button className="link" disabled={active} onClick={() => start(r.tag)}>
                            {r.tag > d.current.version ? "升级到此版本" : "回退到此版本"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </>
  );
}

// --------------------------------------------------------------------------- events

interface AdminEvent {
  id: number;
  at: string;
  actor: string;
  action: string;
  target: string | null;
  detail: string | null;
  ip: string;
}
const ACTION: Record<string, string> = {
  "group.create": "新建群组",
  "group.update": "修改群组",
  "group.delete": "删除群组",
  "token.issue": "签发口令",
  "token.update": "修改口令",
  "token.rotate": "轮换口令",
  "token.revoke": "吊销口令",
  "token.bootstrap-file.delete": "删除初始口令文件",
  "banner.set": "发布公告",
  "banner.clear": "撤下公告",
  "backup.create": "备份",
  "backup.delete": "删除备份",
  "backup.download": "下载备份",
  "backup.restore": "恢复备份",
  "backup.schedule": "修改备份计划",
  "ops.restart": "重启",
  "ops.unlock": "解锁 IP",
  "upgrade.start": "发起升级",
};

function Events() {
  const [rows, setRows] = useState<AdminEvent[]>([]);
  const [more, setMore] = useState(true);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const load = useCallback(async (before: number | null) => {
    try {
      const d = await api<{ events: AdminEvent[] }>(`/api/admin/events?limit=100${before ? `&before=${before}` : ""}`);
      setRows((prev) => (before ? [...prev, ...d.events] : d.events));
      setMore(d.events.length === 100);
    } catch (e) {
      setErr(errText(e));
    }
  }, []);
  useEffect(() => void load(null), [load]);
  const f = q.trim().toLowerCase();
  const shown = rows.filter((e) => !f || `${e.actor} ${ACTION[e.action] ?? e.action} ${e.target ?? ""} ${e.detail ?? ""} ${e.ip}`.toLowerCase().includes(f));
  return (
    <Card title="操作记录" right={<input className="recent-filter" placeholder="按操作者、操作、内容、IP 筛选" value={q} onChange={(e) => setQ(e.target.value)} />}>
      {err && <div className="adm-err">{err}</div>}
      <div className="tb-wrap">
        <table className="tb adm-tb">
          <thead>
            <tr>
              <th>时间</th>
              <th>操作者</th>
              <th>操作</th>
              <th>内容</th>
              <th>来源 IP</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => (
              <tr key={e.id}>
                <td className="nowrap muted">{when(e.at)}</td>
                <td className="nowrap">{e.actor}</td>
                <td className="nowrap b">{ACTION[e.action] ?? e.action}</td>
                <td>{e.detail ?? e.target}</td>
                <td className="mono muted">{e.ip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {more && (
        <button className="rank-more" onClick={() => void load(rows.at(-1)?.id ?? null)}>
          加载更早的记录
        </button>
      )}
    </Card>
  );
}
