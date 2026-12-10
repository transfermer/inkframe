"use client";

import { useEffect, useState } from "react";

function rel(ms: number) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return "剛剛";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} 分鐘前`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} 小時前`;
  return `${Math.round(h / 24)} 天前`;
}

/** Static HTML carries an absolute time; the browser turns it into "n 分鐘前". */
export function RelTime({ at, fallback }: { at: number; fallback: string }) {
  const [text, setText] = useState(fallback);
  useEffect(() => {
    const tick = () => setText(rel(at));
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, [at]);
  return <time dateTime={new Date(at).toISOString()}>{text}</time>;
}
