import { useEffect, useRef, useState, type FormEvent } from "react";
import { fmtTime, useAnnotations, type Annotation } from "../annotations";
import type { Spec } from "../data";
import type { HexMode } from "../types";

const MAX_BODY = 2000;

/** Which source block a note is being written about. */
export interface NoteTarget {
  key: string;
  hash: string | null;
  page: number;
  lang: string;
}

/**
 * Connection form: access token and nickname are both required on first connect.
 * When a token is already stored but no nickname is set, only the nickname is asked for.
 */
export function AnnAccess() {
  const ann = useAnnotations();
  const needToken = ann.conn !== "ok";
  const [token, setToken] = useState("");
  const [nick, setNickInput] = useState(ann.nick);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!nick.trim()) return;
    if (!needToken) return ann.setNick(nick.trim());
    setBusy(true);
    await ann.connect(token, nick);
    setBusy(false);
  };
  const hint = needToken
    ? `${ann.conn === "error" ? "批注服务暂不可用。" : "批注需要访问令牌和昵称。"}令牌在运行服务的机器上：viewer/data/annotation-token.txt。`
    : "批注前请先填写昵称，之后会默认以此身份批注。";
  return (
    <form className="ann-access" onSubmit={submit}>
      <div className="muted ann-note">{hint}</div>
      {needToken && (
        <input type="password" autoComplete="off" placeholder="访问令牌" value={token} onChange={(e) => setToken(e.target.value)} />
      )}
      <label className="ann-nick">
        昵称
        <input value={nick} maxLength={32} placeholder="必填，记在你的批注上" onChange={(e) => setNickInput(e.target.value)} />
      </label>
      <div className="ann-row">
        <span className="muted">{ann.conn === "loading" ? "正在连接…" : ""}</span>
        <button type="submit" disabled={busy || !nick.trim() || (needToken && !token.trim())}>
          {needToken ? "连接" : "保存昵称"}
        </button>
      </div>
      {ann.error && <div className="ann-err">{ann.error}</div>}
    </form>
  );
}

/** Current identity, shown by default and used for every new note or status change. */
function NickBar() {
  const ann = useAnnotations();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  if (!editing)
    return (
      <div className="ann-nickbar">
        <span className="muted">批注身份：</span>
        <b>{ann.nick}</b>
        <button
          className="link"
          onClick={() => {
            setDraft(ann.nick);
            setEditing(true);
          }}
        >
          修改
        </button>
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
    if (!ann.nick.trim()) return onError("请先填写昵称");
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
    if (!ann.nick.trim()) return setErr("请先填写昵称");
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
      {ann.conn !== "ok" || !ann.nick.trim() ? (
        <AnnAccess />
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
export function AnnTab({ spec, mode, filter, onOpen }: { spec: Spec; mode: HexMode; filter: string; onOpen: (a: Annotation) => void }) {
  const ann = useAnnotations();
  const [show, setShow] = useState<Show>("open");
  if (ann.conn !== "ok" || !ann.nick.trim()) return <AnnAccess />;
  const f = filter.trim().toLowerCase();
  const list = ann.items
    .filter((a) => show === "all" || a.status === show)
    .filter((a) => !f || `${a.key} ${a.author} ${a.body}`.toLowerCase().includes(f))
    .sort((x, y) => y.id - x.id);
  return (
    <div>
      <div className="ann-head">
        <NickBar />
        <div className="seg">
          {(
            [
              ["open", "待处理"],
              ["resolved", "已处理"],
              ["all", "全部"],
            ] as [Show, string][]
          ).map(([k, label]) => (
            <button key={k} className={show === k ? "on" : ""} onClick={() => setShow(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="ann-row">
          <button className="link" onClick={() => void ann.reload()}>
            刷新
          </button>
          <button className="link" onClick={ann.disconnect} title="从本浏览器忘记访问令牌">
            断开
          </button>
        </div>
      </div>
      {list.length === 0 && <div className="muted ann-note">没有符合条件的批注。在正文中悬停段落，点左侧 ✎ 添加。</div>}
      {list.map((a) => {
        const node = spec.node(a.node);
        return (
          <div key={a.id} className={`ann-entry s-${a.status}`} onClick={() => node && onOpen(a)} title={node ? "跳转到该段" : "该章节在当前数据集中不存在"}>
            <div className="ann-meta">
              <code>{a.key}</code>
              {node && <span className="ann-where">{spec.label(node, mode)}</span>}
            </div>
            <div className="ann-excerpt">{a.body}</div>
            <div className="ann-meta">
              <b>{a.author}</b>
              <span className="muted">{fmtTime(a.createdAt)}</span>
              <span className={`ann-state s-${a.status}`}>{a.status === "open" ? "待处理" : "已处理"}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
