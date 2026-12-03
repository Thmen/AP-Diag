import { useEffect, useState } from "react";
import { fmtTime, useAnnotations } from "../annotations";
import { loadDetail, loadSummary, type VisitDetail, type VisitSummary } from "../visits";

/** Footer control: public totals, and a panel whose IP list appears only after the annotation token is connected. */
export function VisitStats() {
  const ann = useAnnotations();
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
      <button className="visit-open" onClick={() => setOpen(true)} title="查看访问次数。来源 IP 需要已连接的批注令牌">
        访问量：{summary ? summary.views : "…"}
      </button>
      {open && <VisitDialog tokenReady={ann.conn === "ok"} onClose={() => setOpen(false)} />}
    </>
  );
}

function VisitDialog({ tokenReady, onClose }: { tokenReady: boolean; onClose: () => void }) {
  const [data, setData] = useState<VisitDetail | null>(null);
  const [summary, setSummary] = useState<VisitSummary | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    let stop = false;
    if (tokenReady) void loadDetail().then((d) => !stop && setData(d));
    else void loadSummary().then((s) => !stop && setSummary(s));
    return () => {
      stop = true;
    };
  }, [tokenReady]);

  const s = data ?? summary;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="visit-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="key-row">
          <b>访问统计</b>
          <span className="muted">按北京时间分日，保留 180 天</span>
          <button className="link key-close" onClick={onClose}>
            ×
          </button>
        </div>
        {!s && <div className="muted ann-note">正在读取…</div>}
        {s && (
          <div className="visit-nums">
            <span>累计 <b>{s.views}</b></span>
            <span>今日 <b>{s.today}</b></span>
            <span>独立 IP <b>{s.ips}</b></span>
            <span>今日 IP <b>{s.todayIps}</b></span>
            <span>标签页 <b>{s.sessions}</b></span>
          </div>
        )}
        {data && (
          <>
            <h4>最近 14 天</h4>
            <table className="visit-table">
              <tbody>
                {data.days.map((d) => (
                  <tr key={d.day}>
                    <td>{d.day}</td>
                    <td>{d.views} 次</td>
                    <td>{d.ips} 个 IP</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h4>访问最多的地址</h4>
            <table className="visit-table">
              <tbody>
                {data.paths.map((p) => (
                  <tr key={p.path}>
                    <td className="visit-path">{p.path}</td>
                    <td>{p.views}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h4>最近访问</h4>
            <table className="visit-table">
              <tbody>
                {data.recent.map((r, i) => (
                  <tr key={i}>
                    <td>{fmtTime(r.at)}</td>
                    <td>{r.ip}</td>
                    <td className="visit-path" title={r.ua ?? ""}>
                      {r.path}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {!tokenReady && <div className="muted ann-note">来源 IP、具体网址和逐日明细需要先在“批注”里连接访问令牌。计数对所有打开页面的人累加，不需要登录。</div>}
      </div>
    </div>
  );
}
