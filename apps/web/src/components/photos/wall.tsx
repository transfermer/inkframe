"use client";

import tx from "@locale/components/photos/wall";
import { useCallback, useEffect, useState } from "react";
import type { Exif, Photo } from "@/server/photos";

const src = (p: Photo, w: number) => `/m/${p.shortId}?w=${w}`;
const srcSet = (p: Photo) => (p.widths.length ? p.widths.map((w) => `/m/${p.shortId}?w=${w} ${w}w`).join(", ") : undefined);

function shutter(t?: number) {
  if (!t) return null;
  return t >= 1 ? `${t}s` : `1/${Math.round(1 / t)}s`;
}

/** Exif time is the camera's wall clock: show it as written ("2026-11-03 16:42"); only a full
 *  ISO timestamp with a zone (older uploads) is converted to the site time zone. */
function takenAt(v: string, tz: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(v);
  if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: tz }).format(d);
}

export function exifRows(e: Exif | null, tz: string): [string, string][] {
  if (!e) return [];
  const rows: [string, string | null | undefined][] = [
    [tx.camera, [e.Make && !String(e.Model ?? "").startsWith(String(e.Make)) ? e.Make : null, e.Model].filter(Boolean).join(" ") || null],
    [tx.lens, e.LensModel],
    [tx.focalLength, e.FocalLength ? `${Math.round(e.FocalLength)} mm${e.FocalLengthIn35mmFormat ? tx.equivMm(e.FocalLengthIn35mmFormat) : ""}` : null],
    [tx.aperture, e.FNumber ? `f/${e.FNumber}` : null],
    [tx.shutter, shutter(e.ExposureTime)],
    ["ISO", e.ISO ? String(e.ISO) : null],
    [tx.taken, e.DateTimeOriginal ? takenAt(e.DateTimeOriginal, tz) : null],
    [tx.location, e.latitude != null && e.longitude != null ? `${e.latitude.toFixed(4)}, ${e.longitude.toFixed(4)}` : null],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]);
}

/** Masonry (CSS columns) + lightbox with keyboard navigation and an Exif panel. */
export function PhotoWall({ photos, tz }: { photos: Photo[]; tz: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const go = useCallback((d: number) => setOpen((i) => (i === null ? null : (i + d + photos.length) % photos.length)), [photos.length]);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // preload neighbours
    for (const d of [1, -1]) {
      const n = photos[(open + d + photos.length) % photos.length];
      if (n) new Image().src = src(n, 1920);
    }
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, close, go, photos]);

  const cur = open !== null ? photos[open] : null;
  const rows = cur ? exifRows(cur.exif, tz) : [];
  return (
    <>
      <div className="wall">
        {photos.map((p, i) => (
          <figure key={p.id} className="wall-it" style={{ aspectRatio: `${p.width} / ${p.height}` }}>
            <button type="button" onClick={() => setOpen(i)} aria-label={tx.view(p.caption || p.alt || p.title || tx.photos)}>
              <img src={src(p, 640)} srcSet={srcSet(p)} sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 33vw" alt={p.alt ?? p.caption ?? ""} width={p.width} height={p.height} loading={i < 6 ? "eager" : "lazy"} decoding="async" />
            </button>
            {p.caption ? <figcaption>{p.caption}</figcaption> : null}
          </figure>
        ))}
      </div>
      {cur ? (
        <div className="lb" role="dialog" aria-modal aria-label={tx.photoViewer} onClick={close}>
          <div className="lb-stage" onClick={(e) => e.stopPropagation()}>
            <img key={cur.id} src={src(cur, 1920)} srcSet={srcSet(cur)} sizes="80vw" alt={cur.alt ?? cur.caption ?? ""} />
            <aside className="lb-exif" data-testid="exif">
              <div className="mono muted">{open! + 1} / {photos.length} · {cur.albumTitle}</div>
              {cur.caption ? <p className="lb-cap">{cur.caption}</p> : null}
              {rows.length ? (
                <dl>
                  {rows.map(([k, v]) => (
                    <div key={k}><dt className="mono">{k}</dt><dd>{v}</dd></div>
                  ))}
                </dl>
              ) : <p className="muted">{tx.noExifData}</p>}
              <div className="lb-nav">
                <button type="button" className="btn sm" onClick={() => go(-1)} aria-label={tx.previous}>←</button>
                <button type="button" className="btn sm" onClick={() => go(1)} aria-label={tx.next}>→</button>
                <button type="button" className="btn sm" onClick={close}>{tx.closeEsc}</button>
              </div>
            </aside>
          </div>
        </div>
      ) : null}
    </>
  );
}
