import { useState } from "react";
import type { Spec } from "../data";
import type { SummaryProps } from "./Summaries";

const GENERAL_RE = /in general supported by each diagnostic service|shall be supported by each diagnostic service/i;

/** Columns: NRCs listed in some service's NRC table, then the Table A.1 NRCs every service supports. */
export function matrixColumns(spec: Spec): { cols: string[]; general: string[] } {
  const listed = [...new Set(spec.data.services.flatMap((s) => s.nrcs))].sort();
  const general = spec.data.nrcs.filter((n) => !n.end && GENERAL_RE.test(n.desc)).map((n) => n.code);
  return { cols: [...listed, ...general.filter((c) => !listed.includes(c))], general };
}

export function Matrix({ spec, mode, onOpen }: SummaryProps) {
  const [hover, setHover] = useState<{ sid?: string; code?: string }>({});
  const hex = (c: string) => (mode === "0x" ? `0x${c}` : `${c}\u2081\u2086`);
  const { cols, general } = matrixColumns(spec);
  const rows = [...spec.data.services].sort((a, b) => parseInt(a.sid, 16) - parseInt(b.sid, 16));
  const nrcSection = (node: string) => spec.descendants(node).find((d) => /negative response codes/i.test(d.title))?.id ?? node;

  return (
    <div className="matrix-wrap">
      <h2>服务 × NRC 矩阵</h2>
      <div className="table-wrap">
        <table className="matrix">
          <thead>
            <tr>
              <th className="sticky">SID / 服务</th>
              {cols.map((c) => {
                const n = spec.nrcByCode.get(c);
                return (
                  <th
                    key={c}
                    className={`${general.includes(c) ? "general" : ""}${hover.code === c ? " hl" : ""}`}
                    title={n ? `${n.name} (${n.mnemonic})` : c}
                    onClick={() => onOpen("A.1", "tbl-A-1")}
                  >
                    <div className="vcol">
                      <b>{hex(c)}</b>
                      <span>{n?.mnemonic}</span>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.sid} className={hover.sid === s.sid ? "hl" : ""}>
                <th className="sticky row-head" onClick={() => onOpen(s.node)}>
                  <span className="sid">{hex(s.sid)}</span> {s.name}
                </th>
                {cols.map((c) => {
                  const on = s.nrcs.includes(c);
                  const gen = !on && general.includes(c);
                  return (
                    <td
                      key={c}
                      className={`${on ? "on" : gen ? "gen" : ""}${hover.code === c ? " hl" : ""}`}
                      onMouseEnter={() => setHover({ sid: s.sid, code: c })}
                      onMouseLeave={() => setHover({})}
                      onClick={() => on && onOpen(nrcSection(s.node))}
                      title={`${s.name} × ${spec.nrcByCode.get(c)?.name ?? c}`}
                    >
                      {on ? "●" : gen ? "◌" : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="table-notes">
        <dt>图例</dt>
        <dd>
          <span className="mark on">●</span> 该 NRC 列在服务的 “Supported negative response codes” 表中；
          <span className="mark gen">◌</span> 该 NRC 在 Table A.1 中注明各服务通用，服务表中不单独列出。
        </dd>
        <dt>操作</dt>
        <dd>点击圆点跳到该服务的 NRC 小节，点击行首跳到服务章节，点击列头跳到 Table A.1。</dd>
        <dt>说明</dt>
        <dd>数据由脚本从 PDF 表格自动抽取，结论以 PDF 原文为准。</dd>
      </dl>
    </div>
  );
}
