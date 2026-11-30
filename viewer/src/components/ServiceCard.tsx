import { useMemo, useState } from "react";
import { fmtHex, type Spec } from "../data";
import type { HexMode, MessageDef, Service, SessionCell } from "../types";

interface Props {
  spec: Spec;
  svc: Service;
  mode: HexMode;
  onOpen: (id: string, anchor?: string) => void;
}

export function ServiceCard({ spec, svc, mode, onOpen }: Props) {
  const hex = (c: string) => (mode === "0x" ? `0x${c}` : `${c}\u2081\u2086`);
  const variants = useMemo(() => pairMessages(svc), [svc]);
  const [vi, setVi] = useState(0);
  const v = variants[Math.min(vi, variants.length - 1)];
  const nrcNode = spec.descendants(svc.node).find((d) => /negative response codes/i.test(d.title));
  const subs = svc.subfunctions.filter((s) => !/reserved/i.test(s.name));

  return (
    <div className="svc-card">
      <div className="svc-head">
        <div className="sid-flow">
          <span className="sid-box req" title="请求 SID">
            {hex(svc.sid)}
          </span>
          <span className="arrow">→</span>
          <span className="sid-box pos" title="正响应 SID = 请求 SID + 0x40">
            {hex(svc.rsid)}
          </span>
          <span className="sid-box neg" title="负响应：7F + 请求 SID + NRC">
            {hex("7F")} {hex(svc.sid)} NRC
          </span>
        </div>
        <div className="svc-meta">
          <b>{svc.name}</b>
          <span className="muted">{svc.unitTitle}</span>
        </div>
        {svc.sessions && (
          <div className="sessions">
            <Session label="defaultSession" cell={svc.sessions.default} />
            <Session label="non-default" cell={svc.sessions.nonDefault} />
          </div>
        )}
      </div>

      <div className="svc-grid">
        {subs.length > 0 && (
          <div className="svc-block">
            <h4>
              子功能 <span className="muted">（bit 7 = suppressPosRspMsgIndicationBit）</span>
            </h4>
            <div className="sf-list">
              {subs.map((s) => {
                const idx = variants.findIndex((x) => x.sub === s.name);
                return (
                  <div
                    key={s.code}
                    className={`sf-row${idx >= 0 ? " linked" : ""}${idx >= 0 && idx === vi ? " on" : ""}`}
                    onClick={() => (idx >= 0 ? setVi(idx) : svc.subfunctionNode && onOpen(svc.subfunctionNode))}
                    title={idx >= 0 ? "查看该子功能的报文格式" : "跳到子功能定义"}
                  >
                    <span className="sid">
                      {s.codes ? fmtHex(s.codes, mode) : hex(s.code)}
                      {s.end ? `–${hex(s.end)}` : ""}
                    </span>
                    <span className={`sf-name${s.name ? "" : " muted"}`}>{s.name || "（名称见原文子功能表）"}</span>
                    {s.cvt && <span className={`cvt cvt-${s.cvt[0]}`}>{s.cvt}</span>}
                    <span className="mnemonic">{s.mnemonic}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div className="svc-block">
          <h4>
            支持的 NRC{" "}
            {nrcNode && (
              <button className="link" onClick={() => onOpen(nrcNode.id)}>
                {nrcNode.num} →
              </button>
            )}
          </h4>
          <div className="chips">
            {svc.nrcs.map((c) => {
              const n = spec.nrcByCode.get(c);
              return (
                <span key={c} className="chip nrc-chip" title={[spec.nrcZh(c), n?.desc.slice(0, 200)].filter(Boolean).join("\n")}>
                  <b>{hex(c)}</b> {n?.name ?? ""}
                  {spec.translated && spec.nrcZh(c) && <span className="zh-gloss">{spec.nrcZh(c)}</span>}
                </span>
              );
            })}
            {!svc.nrcs.length && <span className="muted">未从服务 NRC 表中抽取到</span>}
          </div>
        </div>
      </div>

      {v && (
        <div className="svc-block">
          <h4>
            报文格式
            {variants.length > 1 && (
              <select value={vi} onChange={(e) => setVi(Number(e.target.value))}>
                {variants.map((x, i) => (
                  <option key={i} value={i}>
                    {x.sub ?? x.label}
                  </option>
                ))}
              </select>
            )}
          </h4>
          {v.req && <ByteStrip title="请求" def={v.req} spec={spec} mode={mode} onOpen={onOpen} />}
          {v.rsp && <ByteStrip title="正响应" def={v.rsp} spec={spec} mode={mode} onOpen={onOpen} />}
        </div>
      )}
      <div className="muted svc-foot">卡片由脚本从 PDF 文字与 Markdown 表格抽取，合并单元格按原样显示；以下正文与 PDF 为准。</div>
    </div>
  );
}

function Session({ label, cell }: { label: string; cell: SessionCell }) {
  const sym = cell.state === "yes" ? "✓" : cell.state === "no" ? "✗" : "△";
  return (
    <span className={`session s-${cell.state}`} title={cell.note || (cell.state === "yes" ? "允许" : "不适用")}>
      {sym} {label}
    </span>
  );
}

interface Variant {
  label: string;
  sub?: string;
  req?: MessageDef;
  rsp?: MessageDef;
}

function subOf(caption: string): string | undefined {
  return /SubFunction\s*=\s*([A-Za-z]+)/.exec(caption)?.[1];
}

function pairMessages(svc: Service): Variant[] {
  if (!svc.requests.length && !svc.responses.length) return [];
  const out: Variant[] = [];
  for (const req of svc.requests) {
    const sub = subOf(req.caption);
    const rsp = svc.responses.find((r) => sub && subOf(r.caption) === sub) ?? (svc.responses.length === 1 ? svc.responses[0] : undefined);
    out.push({ label: req.caption.replace(/^Table [\w.]+ — /, ""), sub, req, rsp });
  }
  for (const rsp of svc.responses)
    if (!out.some((v) => v.rsp === rsp)) {
      const sub = subOf(rsp.caption);
      const v = out.find((x) => x.sub && x.sub === sub && !x.rsp);
      if (v) v.rsp = rsp;
      else if (!out.length || sub) out.push({ label: rsp.caption.replace(/^Table [\w.]+ — /, ""), sub, rsp });
      else if (!out[0].rsp) out[0].rsp = rsp;
    }
  return out;
}

/** "#2#3" spans two bytes; "#4:#m+3" / "#n" is variable length. */
function byteSpan(cell: string): { n: number; variable: boolean } {
  const marks = cell.match(/#[^#\s:：•]+/g) ?? [];
  const variable = /[:：•]/.test(cell) || /#\s*[a-z(]/i.test(cell);
  return { n: Math.max(1, Math.min(4, marks.length)), variable };
}

function ByteStrip({ title, def, spec, mode, onOpen }: { title: string; def: MessageDef; spec: Spec; mode: HexMode; onOpen: (id: string, a?: string) => void }) {
  const cap = spec.captionById.get(def.table);
  return (
    <div className="strip">
      <div className="strip-title">
        <span>{title}</span>
        <button className="link" onClick={() => cap?.node && onOpen(cap.node, cap.anchor)}>
          {def.caption.replace(/ — .*$/, "")} →
        </button>
      </div>
      <div className="bytes">
        {def.rows.map((r, i) => {
          const { n, variable } = byteSpan(r[0]);
          const cvt = [...new Set((r[2] ?? "").replace(/[^MUC0-9]/g, "").match(/[MUC]\d?/g) ?? [])].join("/");
          const value = /^([0-9A-F]{2,8}\u2081\u2086(?:\s*(?:to|–|-)\s*[0-9A-F]{2,8}\u2081\u2086)?)/.exec((r[3] ?? "").trim())?.[1] ?? r[3];
          return (
            <div
              key={i}
              className={`byte cvt-b-${cvt[0] ?? "x"}${variable ? " var" : ""}`}
              style={{ flexGrow: variable ? 1.6 : n, minWidth: 92 * (variable ? 1.4 : n) }}
              title={`${r[1]}\n${r[2]} · ${r[3]} · ${r[4] ?? ""}`}
            >
              <div className="b-pos">{r[0] || "…"}</div>
              <div className="b-name">{fmtHex(r[1].replace(/\s*=\s*\[\s*$/, ""), mode)}</div>
              <div className="b-val">{fmtHex(value ?? "", mode)}</div>
              <div className="b-foot">
                <span className={`cvt cvt-${cvt[0] ?? "x"}`}>{cvt || "—"}</span>
                <span className="mnemonic">{r[4]}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
