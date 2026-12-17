import { useCallback, useEffect, useState } from "react";
import { useInterval } from "./charts";

interface BannerData {
  text: string;
  level: "info" | "warn";
}

const HIDDEN_KEY = "viewer.banner.hidden";
const REFRESH_MS = 5 * 60_000;

/** The admin panel's announcement (GET /api/banner), across the top until closed; a changed text shows again. */
export function Banner() {
  const [b, setB] = useState<BannerData | null>(null);
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDDEN_KEY) ?? "");
  const load = useCallback(() => {
    fetch("/api/banner")
      .then((r) => (r.ok ? (r.json() as Promise<{ banner: BannerData | null }>) : { banner: null }))
      .then((d) => setB(d.banner), () => undefined);
  }, []);
  useEffect(load, [load]);
  useInterval(load, REFRESH_MS);
  useEffect(() => {
    addEventListener("focus", load);
    return () => removeEventListener("focus", load);
  }, [load]);
  if (!b || hidden === b.text) return null;
  return (
    <div className={`banner ${b.level}`} role="status">
      <span>{b.text}</span>
      <button
        aria-label="关闭公告"
        title="关闭（内容更新后会再次显示）"
        onClick={() => {
          localStorage.setItem(HIDDEN_KEY, b.text);
          setHidden(b.text);
        }}
      >
        ×
      </button>
    </div>
  );
}
