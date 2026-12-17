import { useCallback, useEffect, useState } from "react";
import { fmtTime, useAnnotations } from "../annotations";
import { loadLive, loadStats, loadSummary, type LiveData, type LiveScale, type StatsData, type VisitSummary } from "../visits";
import { BarChart, Composition, Heatmap, Legend, Meter, RankList, Segmented, Tabs, fmtNum, useInterval, type Series } from "./charts";

const C = { navy: "var(--st-series)", teal: "#2dd4bf", amber: "#f59e0b", red: "#ef4444", gray: "#9ca3af" };
const STATS_MS = 60_000;
const SCALE: Record<LiveScale, { label: string; span: string; chart: string; refresh: number }> = {
  hour: { label: "小时", span: "最近 1 小时", chart: "最近 1 小时，每分钟", refresh: 10_000 },
  day: { label: "日", span: "最近 24 小时", chart: "最近 24 小时，每小时", refresh: 60_000 },
  month: { label: "月", span: "最近 30 天", chart: "最近 30 天，每天", refresh: 60_000 },
};

/** Footer control: public totals; opens the stats page. */
export function VisitStats() {
  const [summary, setSummary] = useState<VisitSummary | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let stop = false;
    const pull = () => void loadSummary().then((s) => !stop && s && setSummary(s));
    pull();
    addEventListener("viewer-visit", pull);
    const t = setInterval(pull, 60_000);
    return () => {
      stop = true;
      removeEventListener("viewer-visit", pull);
      clearInterval(t);
    };
  }, []);

  return (
    <>
      <button
        className="visit-open"
        onClick={() => setOpen(true)}
        title={summary ? `访问量 ${fmtNum(summary.views)}${summary.kb ? ` · MCP 调用 ${fmtNum(summary.kb.mcp.calls)}` : ""}` : "访问与调用统计"}
      >
        访问统计
      </button>
      {open && <StatsPage onClose={() => setOpen(false)} />}
    </>
  );
}

// --------------------------------------------------------------------------- formatting

const fmtChars = (n: number) => (n >= 10_000 ? `${Number((n / 10_000).toFixed(n >= 1_000_000 ? 0 : 1))} 万字符` : `${fmtNum(n)} 字符`);
const fmtMs = (n: number | null) => (n === null ? "—" : n < 1 ? "<1 ms" : n < 10 ? `${n.toFixed(1)} ms` : `${Math.round(n)} ms`);
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(a === b || a === 0 ? 0 : 1)}%` : "—");
const shortSpec = (s: string) => s.replace(/^ISO /, "");

function ago(iso: string): string {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "刚刚";
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86_400) return `${Math.floor(s / 3600)} 小时前`;
  return `${Math.floor(s / 86_400)} 天前`;
}

const STATUS: Record<string, string> = {
  ok: "成功",
  not_found: "未找到",
  bad_argument: "参数错误",
  bad_query: "查询无效",
  not_available: "无此数据",
  unknown_spec: "未知规范",
  unauthorized: "令牌无效",
  locked: "已锁定",
  rate_limited: "限流",
  quota_exceeded: "超出配额",
};

const KIND: Record<string, string> = {
  clause: "章节",
  table: "表",
  figure: "图",
  service: "服务",
  nrc: "NRC",
  page: "PDF 页",
  toc: "目录",
  term: "术语",
  specs: "规范",
  summary: "速查",
  home: "起始页",
};

function Delta({ cur, prev, days }: { cur: number; prev: number; days: number }) {
  if (!prev && !cur) return null;
  const title = `前 ${days} 天：${fmtNum(prev)}`;
  if (!prev) return <span className="dl up" title={title}>新增</span>;
  const d = (cur - prev) / prev;
  if (Math.abs(d) < 0.005) return <span className="dl" title={title}>持平</span>;
  return (
    <span className={`dl ${d > 0 ? "up" : "down"}`} title={title}>
      {d > 0 ? "↑" : "↓"} {Math.abs(d * 100).toFixed(Math.abs(d) < 0.1 ? 1 : 0)}%
    </span>
  );
}

function Card({ title, right, className = "", children }: { title?: React.ReactNode; right?: React.ReactNode; className?: string; children: React.ReactNode }) {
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

// --------------------------------------------------------------------------- page

function StatsPage({ onClose }: { onClose: () => void }) {
  const ann = useAnnotations();
  const tokenReady = ann.me?.role === "admin";
  const [scale, setScale] = useState<LiveScale>("hour");
  const [days, setDays] = useState(30);
  const [live, setLive] = useState<LiveData | null>(null);
  const [data, setData] = useState<StatsData | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const pullLive = useCallback(() => {
    loadLive(scale, tokenReady).then(setLive, (e: Error) => setErr(e.message));
  }, [scale, tokenReady]);
  const pullStats = useCallback(() => {
    loadStats(days, tokenReady).then(
      (d) => {
        setData(d);
        setErr(null);
      },
      (e: Error) => setErr(e.message),
    );
  }, [days, tokenReady]);
  useEffect(pullLive, [pullLive]);
  useEffect(pullStats, [pullStats]);
  useInterval(pullLive, SCALE[scale].refresh);
  useInterval(pullStats, STATS_MS);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);

  const go = (href: string | null) => {
    if (!href) return;
    location.hash = href;
    onClose();
  };
  const full = !!data?.full;

  return (
    <div className="st">
      <div className="st-wrap">
        <header className="st-head">
          <div className="st-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22">
              <rect x="3" y="12" width="4" height="8" rx="1" style={{ fill: C.teal }} />
              <rect x="10" y="7" width="4" height="13" rx="1" style={{ fill: C.navy }} />
              <rect x="17" y="3" width="4" height="17" rx="1" style={{ fill: C.navy }} />
            </svg>
          </div>
          <div className="st-title">
            <h1>规范阅读器 · 使用统计</h1>
            <div className="st-live">
              <span className="dot" />
              实时{live && <span className="muted"> · {fmtTime(live.generatedAt).slice(11)} 更新</span>}
            </div>
          </div>
          <div className="st-head-right">
            <Segmented options={(live?.scales ?? (Object.keys(SCALE) as LiveScale[])).map((s) => ({ key: s, label: SCALE[s].label }))} value={scale} onChange={setScale} />
            <button className="st-close" onClick={onClose} title="关闭（Esc）" aria-label="关闭">
              ×
            </button>
          </div>
        </header>

        {err && <div className="st-note err">读取统计失败：{err}</div>}
        {data && !full && (
          <div className="st-note">只显示计数。用管理员口令登录后（侧栏“批注”或页脚“管理”），可查看具体页面、查询内容与检索词、各口令用量与配额、来源 IP，以及最近活动。</div>
        )}

        {live && <Live live={live} go={go} />}

        <div className="st-section">
          <h2>历史</h2>
          {data && (
            <span className="muted">
              {data.period.from} 至 {data.period.to}
            </span>
          )}
          <div className="st-section-right">
            <Segmented options={(data?.period.periods ?? [7, 30, 90, 180]).map((d) => ({ key: d, label: `${d} 天` }))} value={days} onChange={setDays} />
          </div>
        </div>
        {!data && !err && <div className="muted pad">正在统计…</div>}
        {data && <History data={data} go={go} />}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- real time

function Live({ live, go }: { live: LiveData; go: (href: string | null) => void }) {
  const [side, setSide] = useState<"clients" | "specs" | "ips">("clients");
  const sc = SCALE[live.scale];
  const series: Series[] = [
    { key: "views", label: "页面访问", color: C.navy, values: live.buckets.map((m) => m.views) },
    ...(live.kbAvailable
      ? [
          { key: "mcp", label: "MCP 调用", color: C.teal, values: live.buckets.map((m) => m.mcp) },
          { key: "rest", label: "REST 调用", color: C.amber, values: live.buckets.map((m) => m.rest) },
        ]
      : []),
  ];
  const sideTabs = [
    { key: "clients" as const, label: "客户端" },
    { key: "specs" as const, label: "规范" },
    ...(live.full ? [{ key: "ips" as const, label: "来源 IP" }] : []),
  ];
  return (
    <>
      <Card className="live">
        <div className="live-split">
          <div className="live-now">
            <div className="lbl">活跃访客</div>
            <div className="big">{fmtNum(live.active.total)}</div>
            <div className="muted">
              {sc.span} · 页面访问 {fmtNum(live.views)} 次
            </div>
            <Composition
              parts={[
                { key: "pages", label: "浏览页面", value: live.active.pages, color: C.navy },
                ...(live.kbAvailable
                  ? [
                      { key: "mcp", label: "MCP 客户端", value: live.active.mcp, color: C.teal },
                      { key: "rest", label: "REST 客户端", value: live.active.rest, color: C.amber },
                    ]
                  : []),
              ]}
            />
          </div>
          <div className="live-chart">
            <div className="lbl">{sc.chart}</div>
            <BarChart labels={live.buckets.map((m) => m.t)} series={series} height={190} tipTitle={(i) => live.buckets[i].tip} />
            <Legend series={series} />
          </div>
        </div>
      </Card>

      <div className="st-grid live-grid">
        <Card title={live.full ? "访问的页面" : "阅读的规范"}>
          {live.full ? (
            <RankList
              column="访问"
              empty={`${sc.span}没有人翻页`}
              items={(live.pages ?? []).map((p) => ({
                key: p.key,
                label: p.label,
                hint: shortSpec(p.specLabel),
                value: p.n,
                onClick: p.href ? () => go(p.href) : undefined,
              }))}
            />
          ) : (
            <RankList column="访问" empty={`${sc.span}没有人翻页`} items={live.specs.map((s) => ({ key: s.spec, label: s.label, value: s.n }))} />
          )}
        </Card>
        <Card title={<Tabs options={sideTabs} value={side} onChange={setSide} />}>
          {side === "clients" && <RankList column="访客" items={live.clients.map((c) => ({ key: c.name, label: c.name, value: c.n }))} />}
          {side === "specs" && <RankList column="访问" items={live.specs.map((s) => ({ key: s.spec, label: s.label, value: s.n }))} />}
          {side === "ips" && (
            <RankList
              column="活动"
              items={(live.ips ?? []).map((x) => ({
                key: x.ip,
                label: x.ip,
                mono: true,
                hint: [x.tabs && `${x.tabs} 个标签页`, x.mcp && "MCP", x.rest && "REST"].filter(Boolean).join(" · "),
                value: x.tabs + x.mcp + x.rest,
              }))}
            />
          )}
        </Card>
      </div>
    </>
  );
}

// --------------------------------------------------------------------------- history

function History({ data, go }: { data: StatsData; go: (href: string | null) => void }) {
  const t = data.totals;
  const days = data.period.days;
  const calls = t.mcp + t.rest;
  const [topOf, setTopOf] = useState<"pages" | "specs">(data.full ? "pages" : "specs");
  const [kbOf, setKbOf] = useState<"tools" | "targets" | "terms">("tools");
  const [heatOf, setHeatOf] = useState<"views" | "kb">("views");
  const [cliOf, setCliOf] = useState<"pages" | "kb" | "status">("pages");
  const labels = data.daily.map((d) => d.day.slice(5));
  const series: Series[] = [
    { key: "views", label: "页面访问", color: C.navy, values: data.daily.map((d) => d.views) },
    ...(data.kbAvailable
      ? [
          { key: "mcp", label: "MCP 调用", color: C.teal, values: data.daily.map((d) => d.mcp) },
          { key: "rest", label: "REST 调用", color: C.amber, values: data.daily.map((d) => d.rest) },
        ]
      : []),
  ];
  const kpis = [
    { label: "页面访问", value: fmtNum(t.views), delta: <Delta cur={t.views} prev={t.viewsPrev} days={days} />, sub: `今日 ${fmtNum(t.today.views)}` },
    { label: "访客 IP", value: fmtNum(t.ips), delta: <Delta cur={t.ips} prev={t.ipsPrev} days={days} />, sub: `今日 ${fmtNum(t.today.ips)}` },
    { label: "标签页会话", value: fmtNum(t.sessions), delta: <Delta cur={t.sessions} prev={t.sessionsPrev} days={days} />, sub: `每会话 ${t.pagesPerSession.toFixed(1)} 页` },
    ...(data.kbAvailable
      ? [
          { label: "MCP 调用", value: fmtNum(t.mcp), delta: <Delta cur={t.mcp} prev={t.mcpPrev} days={days} />, sub: `今日 ${fmtNum(t.today.mcp)} · ${t.kbIps} 个来源` },
          { label: "REST 调用", value: fmtNum(t.rest), delta: <Delta cur={t.rest} prev={t.restPrev} days={days} />, sub: `今日 ${fmtNum(t.today.rest)}` },
          {
            label: "调用成功率",
            value: pct(calls - t.kbErrors, calls),
            sub: `出错 ${t.kbErrors} · 被拒 ${t.kbDenied}`,
            level: !calls ? "" : (calls - t.kbErrors) / calls < 0.9 ? "bad" : (calls - t.kbErrors) / calls < 0.99 ? "warn" : "",
          },
          { label: "服务端耗时", value: fmtMs(t.kbAvgMs), sub: `P95 ${fmtMs(t.kbP95Ms)}` },
          { label: "返回内容", value: fmtChars(t.kbChars), sub: calls ? `每次约 ${fmtChars(Math.round(t.kbChars / calls))}` : "—" },
        ]
      : [{ label: "查询服务", value: "未启动", sub: "尚无审计库" }]),
  ];

  return (
    <>
      <Card className="kpi-band">
        {kpis.map((k) => (
          <div key={k.label} className={`kp ${"level" in k ? k.level : ""}`}>
            <div className="lbl">{k.label}</div>
            <div className="kp-v">
              {k.value}
              {"delta" in k && k.delta}
            </div>
            <div className="muted kp-sub">{k.sub}</div>
          </div>
        ))}
      </Card>

      <Card title="每日访问与调用" right={<Legend series={series} />}>
        <BarChart labels={labels} series={series} height={220} tipTitle={(i) => data.daily[i].day} />
      </Card>

      <div className="st-grid">
        <Card
          title={
            <Tabs
              options={[...(data.full ? [{ key: "pages" as const, label: "访问最多的页面" }] : []), { key: "specs" as const, label: "规范" }]}
              value={topOf}
              onChange={setTopOf}
            />
          }
        >
          {topOf === "pages" && data.full ? (
            <RankList
              column="访问"
              items={(data.pages ?? []).map((p) => ({ key: p.key, label: p.label, hint: `${shortSpec(p.specLabel)} · ${p.ips} 个 IP`, value: p.views, onClick: p.href ? () => go(p.href) : undefined }))}
            />
          ) : (
            <RankList column="访问" items={data.specs.filter((s) => s.views).map((s) => ({ key: s.spec, label: s.label, value: s.views }))} />
          )}
        </Card>

        <Card
          title={
            <Tabs
              options={[
                { key: "pages" as const, label: "浏览器" },
                ...(data.kbAvailable
                  ? [
                      { key: "kb" as const, label: "查询客户端" },
                      { key: "status" as const, label: "调用结果" },
                    ]
                  : []),
              ]}
              value={cliOf}
              onChange={setCliOf}
            />
          }
        >
          {cliOf === "pages" && <RankList column="访问" items={data.clients.pages.map((c) => ({ key: c.name, label: c.name, value: c.n }))} />}
          {cliOf === "kb" && <RankList column="调用" items={data.clients.kb.map((c) => ({ key: c.name, label: c.name, value: c.n }))} />}
          {cliOf === "status" && (
            <RankList
              column="次数"
              tint="amber"
              items={data.statuses.map((s) => ({ key: s.status, label: STATUS[s.status] ?? s.status, hint: s.status, value: s.n }))}
            />
          )}
        </Card>

        {data.kbAvailable && (
          <Card
            className="wide"
            title={
              <Tabs
                options={[
                  { key: "tools" as const, label: "查询工具" },
                  ...(data.full ? [{ key: "targets" as const, label: "取用内容" }, { key: "terms" as const, label: "检索词" }] : []),
                ]}
                value={kbOf}
                onChange={setKbOf}
              />
            }
          >
            {kbOf === "tools" && <ToolTable data={data} />}
            {kbOf === "targets" && (
              <RankList
                column="调用"
                items={(data.targets ?? []).map((x) => ({
                  key: x.key,
                  label: (
                    <>
                      <span className="tag">{KIND[x.kind] ?? x.kind}</span>
                      {x.label}
                    </>
                  ),
                  hint: [x.specLabel && shortSpec(x.specLabel), x.mcp === x.calls ? "MCP" : x.mcp ? `MCP ${x.mcp}` : "REST"].filter(Boolean).join(" · "),
                  value: x.calls,
                  onClick: x.href ? () => go(x.href) : undefined,
                }))}
              />
            )}
            {kbOf === "terms" && (
              <RankList
                column="次数"
                empty="本时段没有检索"
                items={(data.terms ?? []).map((q) => ({ key: q.q, label: q.q, mono: true, hint: `${q.specLabel} · ${ago(q.last)}`, value: q.n }))}
              />
            )}
          </Card>
        )}

        <Card
          className="wide"
          title="时段分布"
          right={
            data.kbAvailable && (
              <Tabs
                options={[
                  { key: "views" as const, label: "页面访问" },
                  { key: "kb" as const, label: "查询调用" },
                ]}
                value={heatOf}
                onChange={setHeatOf}
              />
            )
          }
        >
          {heatOf === "views" ? <Heatmap grid={data.heat.views} color={C.navy} unit="次访问" /> : <Heatmap grid={data.heat.kb} color="#14b8a6" unit="次调用" />}
        </Card>
      </div>

      {data.full && (
        <>
          <Card title="口令用量" right={<span className="muted">查询服务配额按口令计算，默认每天 {fmtChars(data.quotaChars)}（北京时间）</span>}>
            <TokenTable data={data} />
          </Card>
          <Card title="来源 IP">
            <SourceTable data={data} />
          </Card>
          <Card title="最近活动">
            <Recent data={data} go={go} />
          </Card>
        </>
      )}
    </>
  );
}

function ToolTable({ data }: { data: StatsData }) {
  const max = Math.max(1, ...data.tools.map((t) => t.calls));
  if (!data.tools.length) return <div className="rank-empty">本时段没有调用</div>;
  return (
    <div className="tb-wrap">
      <table className="tb tools">
        <thead>
          <tr>
            <th>工具</th>
            <th className="r">调用</th>
            <th className="r">出错</th>
            <th className="r" title="服务端处理时间">P95 耗时</th>
            <th className="r">返回</th>
          </tr>
        </thead>
        <tbody>
          {data.tools.map((t) => (
            <tr key={`${t.iface}:${t.tool}`}>
              <td className="nowrap">
                <span className="fillcell" style={{ width: `${(100 * t.calls) / max}%`, background: t.iface === "mcp" ? "var(--sid-soft)" : "var(--warn-soft)" }} />
                <span className={`badge ${t.iface}`}>{t.iface.toUpperCase()}</span> <span className="mono">{t.tool}</span>
              </td>
              <td className="r b">{fmtNum(t.calls)}</td>
              <td className={`r${t.errors ? " warn" : " muted"}`}>{pct(t.errors, t.calls)}</td>
              <td className="r muted" title={`平均 ${fmtMs(t.avgMs)}`}>
                {fmtMs(t.p95Ms)}
              </td>
              <td className="r muted">{fmtChars(t.chars)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TokenTable({ data }: { data: StatsData }) {
  const rows = data.tokens ?? [];
  if (!rows.length) return <div className="rank-empty">本时段没有用口令调用查询服务</div>;
  return (
    <div className="tb-wrap">
      <table className="tb">
        <thead>
          <tr>
            <th>口令</th>
            <th>群组</th>
            <th className="r">调用</th>
            <th className="r">出错</th>
            <th className="r">返回内容</th>
            <th>今日配额</th>
            <th className="r">IP 数</th>
            <th className="r">最近活动</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const quota = s.quota ?? data.quotaChars;
            return (
              <tr key={s.tokenId}>
                <td className="b nowrap">
                  {s.label}
                  {s.shared && <span className="muted"> · 共用</span>}
                </td>
                <td className="muted nowrap">{s.group}</td>
                <td className="r">{fmtNum(s.calls)}</td>
                <td className={`r${s.errors ? " warn" : " muted"}`}>{pct(s.errors, s.calls)}</td>
                <td className="r muted">{fmtChars(s.chars)}</td>
                <td className="nowrap">
                  <Meter value={s.todayChars} max={quota} />
                  <span className="muted">{pct(s.todayChars, quota)}</span>
                </td>
                <td className="r muted">{s.ips}</td>
                <td className="r muted" title={fmtTime(s.last)}>
                  {ago(s.last)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SourceTable({ data }: { data: StatsData }) {
  const rows = data.sources ?? [];
  if (!rows.length) return <div className="rank-empty">暂无数据</div>;
  return (
    <div className="tb-wrap">
      <table className="tb">
        <thead>
          <tr>
            <th>来源 IP</th>
            <th className="r">页面访问</th>
            <th className="r">会话</th>
            <th className="r">MCP</th>
            <th className="r">REST</th>
            <th className="r">出错 / 被拒</th>
            <th className="r">返回内容</th>
            <th className="r">今日返回</th>
            <th>客户端</th>
            <th className="r">最近活动</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.ip}>
              <td className="mono b">{s.ip}</td>
              <td className="r">{fmtNum(s.views)}</td>
              <td className="r">{fmtNum(s.sessions)}</td>
              <td className="r">{fmtNum(s.mcp)}</td>
              <td className="r">{fmtNum(s.rest)}</td>
              <td className={`r${s.errors || s.denied ? " warn" : " muted"}`}>
                {s.errors} / {s.denied}
              </td>
              <td className="r muted">{fmtChars(s.chars)}</td>
              <td className="r muted">{fmtChars(s.todayChars)}</td>
              <td className="muted nowrap" title={s.clients.join("、")}>
                {s.clients[0]}
                {s.clients.length > 1 && ` 等 ${s.clients.length} 种`}
              </td>
              <td className="r muted" title={fmtTime(s.last)}>
                {ago(s.last)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const FILTERS = [
  { key: "all", label: "全部" },
  { key: "page", label: "页面" },
  { key: "mcp", label: "MCP" },
  { key: "rest", label: "REST" },
  { key: "error", label: "出错 / 被拒" },
] as const;

function Recent({ data, go }: { data: StatsData; go: (href: string | null) => void }) {
  const [kind, setKind] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(20);
  useEffect(() => setShown(20), [kind, q]);
  const all = data.recent ?? [];
  const rows = all.filter(
    (r) =>
      (kind === "all" || (kind === "error" ? r.status !== "ok" : r.kind === kind)) &&
      (!q || `${r.ip} ${r.who} ${r.what} ${r.spec} ${r.client}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <>
      <div className="recent-bar">
        <Tabs options={[...FILTERS]} value={kind} onChange={setKind} />
        <input className="recent-filter" placeholder="按 IP、口令、内容、客户端筛选" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted">
          {rows.length} / {all.length} 条（本时段最近 150 条）
        </span>
      </div>
      <div className="tb-wrap">
        <table className="tb">
          <thead>
            <tr>
              <th>时间</th>
              <th>类型</th>
              <th>来源</th>
              <th>内容</th>
              <th>结果</th>
              <th className="r">返回</th>
              <th className="r">耗时</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((r, i) => (
              <tr key={i} className={r.href ? "click" : ""} onClick={() => go(r.href)}>
                <td className="muted nowrap mono" title={r.at}>
                  {fmtTime(r.at).slice(5)}
                </td>
                <td>
                  <span className={`badge ${r.kind}`}>{r.kind === "page" ? "页面" : r.kind.toUpperCase()}</span>
                </td>
                <td className="nowrap">
                  <span className="mono">{r.ip}</span> {r.who && <b>{r.who} </b>}
                  <span className="muted">{r.client}</span>
                </td>
                <td>
                  {r.spec && <span className="muted">{shortSpec(r.spec)} </span>}
                  {r.what}
                </td>
                <td className={`nowrap ${r.status === "ok" ? "muted" : "warn"}`}>{r.kind === "page" ? "" : STATUS[r.status] ?? r.status}</td>
                <td className="r muted">{r.chars === null ? "" : fmtChars(r.chars)}</td>
                <td className="r muted">{r.ms === null ? "" : fmtMs(r.ms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && (
        <button className="rank-more" onClick={() => setShown(shown + 30)}>
          再显示 {Math.min(30, rows.length - shown)} 条（共 {rows.length} 条）
        </button>
      )}
    </>
  );
}
