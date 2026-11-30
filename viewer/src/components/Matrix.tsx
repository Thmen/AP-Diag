import { useState } from "react";
import type { Spec } from "../data";
import type { HexMode } from "../types";

interface Props {
  spec: Spec;
  mode: HexMode;
  onOpen: (id: string, anchor?: string) => void;
}

const GENERAL_RE = /in general supported by each diagnostic service|shall be supported by each diagnostic service/i;

export function Matrix({ spec, mode, onOpen }: Props) {
  const [hover, setHover] = useState<{ sid?: string; code?: string }>({});
  const hex = (c: string) => (mode === "0x" ? `0x${c}` : `${c}\u2081\u2086`);
  const listed = [...new Set(spec.data.services.flatMap((s) => s.nrcs))].sort();
  const general = spec.data.nrcs.filter((n) => !n.end && GENERAL_RE.test(n.desc)).map((n) => n.code);
  const cols = [...listed, ...general.filter((c) => !listed.includes(c))];
  const nrcSection = (node: string) => spec.descendants(node).find((d) => /negative response codes/i.test(d.title))?.id ?? node;

  return (
    <div className="matrix-wrap">
      <h2>服务 × NRC 矩阵</h2>
      <p className="muted">
        行是服务，列是 NRC。● 表示该 NRC 出现在服务的 “Supported negative response codes” 表里；◌ 列是 Table A.1
        中说明“各服务通用、不在服务 NRC 表中单独列出”的 NRC。点击圆点跳到该服务的 NRC 小节，点击列头跳到 Table A.1。
        数据由脚本从 Markdown 表格自动抽取，结论请以 PDF 原文为准。
      </p>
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
            {spec.data.services.map((s) => (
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
    </div>
  );
}
