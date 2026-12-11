"use client";

import { Button } from "@inkframe/ui";
import { useRef, useState } from "react";
import { fmtBytes } from "@/lib/format";
import { deleteMedia, updateMediaAlt } from "@/server/actions/media";
import type { Media } from "@/server/db/schema";
import { useUpload } from "./use-upload";

function exifLine(json: string | null) {
  if (!json) return null;
  try {
    const e = JSON.parse(json) as Record<string, string | number>;
    const parts = [e.Model, e.LensModel, e.FNumber ? `f/${e.FNumber}` : null, e.ExposureTime ? `1/${Math.round(1 / Number(e.ExposureTime))}s` : null, e.ISO ? `ISO ${e.ISO}` : null].filter(Boolean);
    return parts.length ? parts.join(" · ") : null;
  } catch {
    return null;
  }
}

export function MediaLibrary({ initial, driver, keepGps = false }: { initial: Media[]; driver: string; keepGps?: boolean }) {
  const [items, setItems] = useState(initial);
  const [over, setOver] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { upload, busy, error } = useUpload((m) => setItems((prev) => [m, ...prev]), { keepGps });

  return (
    <>
      <div
        className={`drop${over ? " on" : ""}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) void upload(e.dataTransfer.files); }}
      >
        <b>{busy ?? "拖放圖片到這裡，或點擊選擇檔案"}</b>
        <div className="help">在瀏覽器內讀取 Exif（{keepGps ? "保留 GPS" : "不含 GPS"}）、縮放為 640 / 1280 / 1920 並壓縮為 WebP，再上傳到「{driver}」儲存。</div>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} />
      </div>
      {error || msg ? <div className="err">{error || msg}</div> : null}
      <div className="mgrid">
        {items.map((m) => {
          const sizes = Object.keys(JSON.parse(m.sizes ?? "{}"));
          const ex = exifLine(m.exif);
          return (
            <div className="mcard" key={m.id}>
              <div className="th"><img src={`/m/${m.shortId}?w=640`} alt={m.alt ?? ""} loading="lazy" /></div>
              <div className="mbody">
                <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={m.title ?? ""}>{m.title ?? m.shortId}</div>
                <div className="mono muted">{m.width}×{m.height} · {fmtBytes(m.bytes)} · {sizes.join("/")}</div>
                {ex ? <div className="mono muted" style={{ textTransform: "none" }}>{ex}</div> : null}
                <input
                  className="input"
                  defaultValue={m.alt ?? ""}
                  placeholder="替代文字 (alt)"
                  aria-label="替代文字"
                  onBlur={async (e) => {
                    if (e.target.value === (m.alt ?? "")) return;
                    const r = await updateMediaAlt(m.id, e.target.value);
                    if (r.ok) setItems((prev) => prev.map((x) => (x.id === m.id ? { ...x, alt: e.target.value } : x)));
                    else setMsg(r.error);
                  }}
                />
              </div>
              <div className="mfoot">
                <button
                  className="lnk"
                  style={{ textTransform: "none" }}
                  onClick={async () => {
                    await navigator.clipboard.writeText(`${location.origin}/m/${m.shortId}`);
                    setCopied(m.id);
                    setTimeout(() => setCopied(null), 1500);
                  }}
                >
                  {copied === m.id ? "已複製" : `/m/${m.shortId}`}
                </button>
                <Button
                  small
                  ghost
                  onClick={async () => {
                    if (!confirm("移至回收桶？在還原前，已引用的頁面會出現破圖。")) return;
                    const r = await deleteMedia(m.id);
                    if (r.ok) setItems((prev) => prev.filter((x) => x.id !== m.id));
                    else setMsg(r.error);
                  }}
                >
                  刪除
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      {!items.length ? <p className="help">還沒有媒體。</p> : null}
    </>
  );
}
