import { useEffect, useRef, useState, type FormEvent } from "react";
import { fmtTime, useAnnotations, type Annotation } from "../annotations";
import type { Spec } from "../data";
import type { HexMode } from "../types";
import { FoldGroup, groupBy, type ListProps } from "./SideList";

const MAX_BODY = 2000;

/** Which source block a note is being written about. */
export interface NoteTarget {
  key: string;
  hash: string | null;
  page: number;
  lang: string;
}

/**
 * Connection form. First the token (nickname optional); a personal token signs as its holder and is done.
 * A token a group shares still needs a nickname: then only the nickname is asked for.
 */
export function AnnAccess({ card = false }: { card?: boolean }) {
  const ann = useAnnotations();
  const needToken = ann.conn !== "ok";
  const [token, setToken] = useState("");
  const [nick, setNickInput] = useState(ann.nick);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!needToken) return nick.trim() && ann.setNick(nick.trim());
    if (!token.trim()) return;
    setBusy(true);
    await ann.connect(token, nick);
    setBusy(false);
  };
  const connecting = busy || ann.conn === "loading";
  const error = ann.error || (ann.conn === "error" ? "批注服务暂不可用，请稍后重试。" : "");
  return (
    <form className={`ann-access${card ? " card" : ""}`} onSubmit={submit}>
      {card ? (
        <div className="ann-intro">
          <span className="ann-intro-icon" aria-hidden="true">
            ✎
          </span>
          <b>{needToken ? "连接批注服务" : "设置批注昵称"}</b>
          <InfoTip
            text={
              needToken
                ? "批注保存在服务端，团队共享。输入管理员发给你的口令后可以浏览批注；批注者口令还能添加和处理批注。"
                : `这是「${ann.me?.group ?? ""}」共用的口令，批注会记为“昵称（${ann.me?.group ?? "群组"}）”。`
            }
          />
        </div>
      ) : (
        <div className="muted ann-note">{needToken ? "查看和添加批注前，请先输入口令。" : `这是「${ann.me?.group ?? ""}」共用的口令，请填写昵称。`}</div>
      )}
      {needToken && (
        <label className="ann-field">
          <span className="ann-field-label">
            口令
            <InfoTip text="口令请联系管理员获取（管理面板签发）。个人口令自动用持有人姓名署名。" align="start" />
          </span>
          <span className="ann-secret">
            <input
              type={reveal ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              placeholder="粘贴口令（ivw_…）"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
            <button type="button" className="ann-eye" title={reveal ? "隐藏口令" : "显示口令"} aria-label={reveal ? "隐藏口令" : "显示口令"} onClick={() => setReveal(!reveal)}>
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
                {reveal && <path d="M2.5 13.5l11-11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />}
              </svg>
            </button>
          </span>
        </label>
      )}
      <label className="ann-field">
        <span>{needToken ? "昵称（群组共用口令需要）" : "昵称"}</span>
        <input value={nick} maxLength={32} placeholder={needToken ? "个人口令可不填" : "显示在你的批注上"} onChange={(e) => setNickInput(e.target.value)} />
      </label>
      {error && <div className="ann-err">{error}</div>}
      <button type="submit" className="ann-connect" disabled={connecting || (needToken ? !token.trim() : !nick.trim())}>
        {connecting ? "正在连接…" : needToken ? "连接" : "保存昵称"}
      </button>
    </form>
  );
}

/** An ⓘ that shows `text` on hover, or on click until it loses focus. */
function InfoTip({ text, align = "center" }: { text: string; align?: "center" | "start" }) {
  const [open, setOpen] = useState(false);
  return (
    <span className={`info-tip ${align}${open ? " open" : ""}`}>
      <button type="button" aria-label="说明" aria-expanded={open} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="8" cy="4.9" r="0.85" fill="currentColor" />
        </svg>
      </button>
      <span className="info-pop" role="tooltip">
        {text}
      </span>
    </span>
  );
}

/** Current identity, shown by default and used for every new note or status change. */
function NickBar({ compact = false }: { compact?: boolean }) {
  const ann = useAnnotations();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const role = ann.me ? `${ann.me.roleName}口令${ann.me.shared ? "（群组共用）" : "（个人）"}` : "";
  if (!editing)
    return (
      <div className="ann-nickbar" title={compact ? `批注身份：新增和处理批注都记在这个名字下 · ${role}` : role}>
        {!compact && <span className="muted">批注身份：</span>}
        <b>{ann.identity}</b>
        {ann.me?.shared && (
          <button
            className="link"
            onClick={() => {
              setDraft(ann.nick);
              setEditing(true);
            }}
          >
            修改
          </button>
        )}
      </div>
    );
  const save = () => {
    if (!draft.trim()) return;
    ann.setNick(draft.trim());
    setEditing(false);
  };
  return (
    <div className="ann-nickbar">
      <input
        value={draft}
        maxLength={32}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") save();
          if (e.key === "Escape") setEditing(false);
        }}
      />
      <button className="link" disabled={!draft.trim()} onClick={save}>
        保存
      </button>
      <button className="link" onClick={() => setEditing(false)}>
        取消
      </button>
    </div>
  );
}

function Item({ a, hashNow, onError }: { a: Annotation; hashNow: string | null; onError: (m: string) => void }) {
  const ann = useAnnotations();
  const [busy, setBusy] = useState(false);
  const changed = !!a.sourceHash && !!hashNow && a.sourceHash !== hashNow;
  const run = async (fn: () => Promise<string | null>) => {
    if (!ann.ready) return onError("请先填写昵称");
    setBusy(true);
    const e = await fn();
    setBusy(false);
    onError(e ?? "");
  };
  return (
    <div className={`ann-item s-${a.status}`}>
      <div className="ann-meta">
        <b>{a.author}</b>
        <span className="muted">{fmtTime(a.createdAt)}</span>
        <span className={`ann-state s-${a.status}`}>{a.status === "open" ? "待处理" : "已处理"}</span>
        {changed && (
          <span className="ann-stale" title="这条批注之后，该段原文的指纹变了，批注可能已不对应当前内容">
            原文已变更
          </span>
        )}
      </div>
      <div className="ann-body">{a.body}</div>
      {ann.canWrite && (
      <div className="ann-ops">
        <button className="link" disabled={busy} onClick={() => run(() => ann.setStatus(a.id, a.status === "open" ? "resolved" : "open"))}>
          {a.status === "open" ? "标记已处理" : "重新打开"}
        </button>
        <button
          className="link danger"
          disabled={busy}
          onClick={() => window.confirm("删除这条批注？（数据库内仍保留审计记录）") && run(() => ann.remove(a.id))}
        >
          删除
        </button>
      </div>
      )}
    </div>
  );
}

/** Notes of one block plus the form to add another; anchored under the block like the key panel. */
export function AnnPanel({ top, target, onClose }: { top: number; target: NoteTarget; onClose: () => void }) {
  const ann = useAnnotations();
  const list = ann.byKey.get(target.key) ?? [];
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollIntoView({ block: "nearest" });
  }, [list.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async () => {
    if (!ann.ready) return setErr("请先填写昵称");
    if (!text.trim()) return;
    setBusy(true);
    const e = await ann.add({ key: target.key, sourceHash: target.hash, page: target.page, lang: target.lang, body: text });
    setBusy(false);
    if (e) return setErr(e);
    setErr("");
    setText("");
  };

  return (
    <div className="ann-panel" ref={box} style={{ top }} onClick={(e) => e.stopPropagation()}>
      <div className="key-row">
        <b>批注</b>
        <code>{target.key}</code>
        <span className="muted">p.{target.page}</span>
        <button className="link key-close" onClick={onClose}>
          ×
        </button>
      </div>
      {!ann.ready ? (
        <AnnAccess />
      ) : !ann.canWrite ? (
        <>
          {list.length === 0 && <div className="muted ann-note">这一段还没有批注。</div>}
          {list.map((a) => (
            <Item key={a.id} a={a} hashNow={target.hash} onError={setErr} />
          ))}
          <div className="muted ann-note">你的口令是「读者」，只能查看批注；需要添加或处理批注请向管理员申请批注者口令。</div>
        </>
      ) : (
        <>
          {list.length === 0 && <div className="muted ann-note">这一段还没有批注。</div>}
          {list.map((a) => (
            <Item key={a.id} a={a} hashNow={target.hash} onError={setErr} />
          ))}
          <NickBar />
          <textarea
            value={text}
            maxLength={MAX_BODY}
            placeholder="写下发现的问题或修改建议（Ctrl+Enter 提交）"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={3}
          />
          <div className="ann-row">
            <span className="muted">
              {text.length}/{MAX_BODY}
            </span>
            <button className="ann-submit" disabled={busy || !text.trim()} onClick={submit}>
              提交批注
            </button>
          </div>
          {err && <div className="ann-err">{err}</div>}
        </>
      )}
    </div>
  );
}

type Show = "open" | "resolved" | "all";

/** Side-panel tab: every note of this dataset, newest first; click to jump to the block. */
export function AnnTab({ spec, mode, onOpen, filter, desc, group, fold, foldKey }: { spec: Spec; mode: HexMode; onOpen: (a: Annotation) => void } & ListProps) {
  const ann = useAnnotations();
  const [show, setShow] = useState<Show>("open");
  if (!ann.ready) return <AnnAccess card />;
  const f = filter.trim().toLowerCase();
  const dir = desc ? -1 : 1;
  const count: Record<Show, number> = { open: ann.openCount, resolved: ann.items.length - ann.openCount, all: ann.items.length };
  const list = ann.items
    .filter((a) => show === "all" || a.status === show)
    .filter((a) => !f || `${a.key} ${a.author} ${a.body}`.toLowerCase().includes(f))
    .sort((x, y) => dir * (x.id - y.id));
  const entry = (a: Annotation) => {
    const node = spec.node(a.node);
    return (
      <div key={a.id} className={`ann-entry s-${a.status}${node ? "" : " gone"}`} onClick={() => node && onOpen(a)} title={node ? "跳转到该段" : "该章节在当前数据集中不存在"}>
        <div className="ann-loc">
          <span className="ann-where">{node ? spec.label(node, mode) : "（章节已不存在）"}</span>
          <code>{a.key}</code>
        </div>
        <div className="ann-excerpt">{a.body}</div>
        <div className="ann-meta">
          <b>{a.author}</b>
          <span className="muted">{fmtTime(a.createdAt)}</span>
          <span className={`ann-state s-${a.status}`}>{a.status === "open" ? "待处理" : "已处理"}</span>
        </div>
      </div>
    );
  };
  const emptyText = f ? `没有匹配“${filter.trim()}”的批注` : show === "open" ? "没有待处理的批注" : show === "resolved" ? "没有已处理的批注" : "还没有批注";
  // Chapter of a note: its top-level clause, in document order (notes on a clause the dataset no longer has go last).
  const chapterOf = (a: Annotation) => {
    const n = spec.node(a.node);
    return n ? (spec.ancestors(n.id)[0] ?? n).id : "";
  };
  const rank = (id: string) => (id ? spec.order.indexOf(id) : Number.MAX_SAFE_INTEGER);
  const groups = group ? groupBy(list, chapterOf).sort((a, b) => dir * (rank(a[0]) - rank(b[0]))) : [];
  return (
    <div>
      <div className="ann-head">
        <div className="ann-who">
          <span className="ann-avatar" aria-hidden="true">
            {[...ann.identity][0]?.toUpperCase()}
          </span>
          <NickBar compact />
          <button className="ann-icon" title="刷新" aria-label="刷新" onClick={() => void ann.reload()}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M13 8a5 5 0 1 1-1.5-3.55M13 2.5v3h-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button className="ann-icon" title="断开：从本浏览器忘记口令" aria-label="断开" onClick={ann.disconnect}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6M10 11l3-3-3-3M13 8H6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <div className="seg ann-filter">
          {(
            [
              ["open", "待处理"],
              ["resolved", "已处理"],
              ["all", "全部"],
            ] as [Show, string][]
          ).map(([k, label]) => (
            <button key={k} className={show === k ? "on" : ""} onClick={() => setShow(k)}>
              {label}
              <span className="ann-count">{count[k]}</span>
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 && (
        <div className="ann-empty">
          <b>{emptyText}</b>
          <p>{ann.canWrite ? "在正文中悬停段落，点左侧 ✎ 添加批注。" : "你的口令是「读者」，只能查看批注。"}</p>
        </div>
      )}
      {!group && list.map(entry)}
      {groups.map(([ch, items]) => (
        <FoldGroup key={ch || "-"} id={`${foldKey}${ch}`} title={ch ? spec.label(spec.node(ch)!, mode) : "（章节已不存在）"} count={items.length} fold={fold} force={!!f}>
          {items.map(entry)}
        </FoldGroup>
      ))}
    </div>
  );
}
