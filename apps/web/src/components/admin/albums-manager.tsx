"use client";

import tx from "@locale/components/admin/albums-manager";
import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteAlbum, saveAlbum, setAlbumPhotos, type AlbumInput } from "@/server/actions/albums";
import { saveSettingsAction } from "@/server/actions/settings";
import type { Album } from "@/server/db/schema";
import { useUpload } from "./use-upload";

type Res = { ok: true; data: unknown } | { ok: false; error: string };

function useRun() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const run = (fn: () => Promise<Res>, ok: string, after?: (d: unknown) => void) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      setMsg(r.ok ? { tone: "ok", text: ok } : { tone: "err", text: r.error });
      if (r.ok) after?.(r.data);
      router.refresh();
    });
  return { busy, msg, run, setMsg, router };
}

export function exifSummary(json: string | null) {
  if (!json) return "";
  try {
    const e = JSON.parse(json) as Record<string, number | string>;
    return [e.Model, e.FocalLength ? `${Math.round(Number(e.FocalLength))}mm` : null, e.FNumber ? `f/${e.FNumber}` : null, e.ISO ? `ISO ${e.ISO}` : null].filter(Boolean).join(" · ");
  } catch {
    return "";
  }
}

export function AlbumsManager({ rows, keepGps, canSettings }: { rows: (Album & { count: number; cover: string | null })[]; keepGps: boolean; canSettings: boolean }) {
  const { busy, msg, run, router } = useRun();
  const [form, setForm] = useState<AlbumInput>({ title: "", slug: "", description: "", visibility: "public", sort: 0 });
  const [gps, setGps] = useState(keepGps);
  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div className="sec-grid2">
        <section>
          <h2 style={{ marginTop: 0 }}>{tx.newAlbum}</h2>
          <form className="box album-form" style={{ padding: 16, display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); run(() => saveAlbum(form), tx.albumCreated(form.title), (d) => { router.push(`/admin/photos/${(d as { id: number }).id}`); }); }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label className="fld"><span>{tx.name}</span><input className="input" name="title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
              <label className="fld"><span>{tx.slug}</span><input className="input" name="slug" placeholder={tx.auto} value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} /></label>
            </div>
            <label className="fld"><span>{tx.description}</span><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
            <div><Button small primary type="submit" disabled={busy}>{tx.create}</Button></div>
          </form>
        </section>
        {canSettings ? (
          <section>
            <h2 style={{ marginTop: 0 }}>{tx.privacy}</h2>
            <div className="box" style={{ padding: 16 }}>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={gps} onChange={(e) => setGps(e.target.checked)} /> {tx.keepGpsLocationUpload}</label>
              <p className="help">{tx.imagesReEncodedWebp}</p>
              <Button small disabled={busy} onClick={() => run(() => saveSettingsAction("photos", { keepGps: gps }), tx.saved)}>{tx.save}</Button>
            </div>
          </section>
        ) : null}
      </div>
      <div className="mgrid" style={{ marginTop: 24 }}>
        {rows.map((a) => (
          <div className="mcard" key={a.id} data-album={a.slug}>
            <a className="th" href={`/admin/photos/${a.id}`}>
              {a.cover ? <img src={`/m/${a.cover}?w=640`} alt="" loading="lazy" /> : <span className="muted mono">{tx.noPhotosYet}</span>}
            </a>
            <div className="mbody">
              <a href={`/admin/photos/${a.id}`}><b>{a.title}</b></a>
              <div className="mono muted">{tx.photosPhotos(a.slug, a.count)}{a.visibility === "hidden" ? tx.hidden : ""}</div>
            </div>
            <div className="mfoot">
              <a className="lnk" href={`/admin/photos/${a.id}`}>{tx.edit}</a>
              <button className="lnk" disabled={busy} onClick={() => confirm(tx.deleteAlbumPhotosStay(a.title)) && run(() => deleteAlbum(a.id), tx.movedTrash)}>{tx.delete}</button>
            </div>
          </div>
        ))}
        {!rows.length ? <p className="muted">{tx.noAlbumsYet}</p> : null}
      </div>
    </>
  );
}

type P = { mediaId: number; caption: string | null; shortId: string; exif: string | null; title: string | null };
type L = { id: number; shortId: string; title: string | null; exif: string | null };

export function AlbumEditor({ album, photos, library, keepGps }: { album: Album; photos: P[]; library: L[]; keepGps: boolean }) {
  const { busy, msg, run } = useRun();
  const [meta, setMeta] = useState<AlbumInput>({ id: album.id, title: album.title, slug: album.slug, description: album.description ?? "", coverMediaId: album.coverMediaId, visibility: album.visibility, sort: album.sort });
  const [list, setList] = useState(photos);
  const [lib, setLib] = useState(library);
  const [drag, setDrag] = useState<number | null>(null);
  const { upload, busy: upBusy, error } = useUpload((m) => {
    setLib((prev) => [{ id: m.id, shortId: m.shortId, title: m.title, exif: m.exif }, ...prev]);
    setList((prev) => [...prev, { mediaId: m.id, caption: null, shortId: m.shortId, exif: m.exif, title: m.title }]);
  }, { keepGps });
  const inAlbum = new Set(list.map((p) => p.mediaId));
  const move = (from: number, to: number) => setList((l) => { const n = [...l]; const [x] = n.splice(from, 1); n.splice(to, 0, x); return n; });
  const savePhotos = () => run(() => setAlbumPhotos(album.id, list.map((p) => ({ mediaId: p.mediaId, caption: p.caption }))), tx.savedPhotos(list.length));

  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      {error ? <div className="err">{error}</div> : null}
      <div className="two">
        <section>
          <h2 style={{ marginTop: 0 }}>{tx.photosDragReorder(list.length)}</h2>
          <div className="album-grid">
            {list.map((p, i) => (
              <figure key={p.mediaId} className={`album-it${meta.coverMediaId === p.mediaId ? " cover" : ""}`} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag != null) move(drag, i); setDrag(null); }}>
                <img src={`/m/${p.shortId}?w=640`} alt="" loading="lazy" />
                <input className="input" placeholder={tx.caption} value={p.caption ?? ""} onChange={(e) => setList(list.map((x) => (x.mediaId === p.mediaId ? { ...x, caption: e.target.value } : x)))} />
                <figcaption className="mono muted">{exifSummary(p.exif) || tx.noExif}</figcaption>
                <div className="album-acts">
                  <button className="lnk" type="button" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={tx.earlier}>←</button>
                  <button className="lnk" type="button" disabled={i === list.length - 1} onClick={() => move(i, i + 1)} aria-label={tx.later}>→</button>
                  <button className="lnk" type="button" onClick={() => setMeta({ ...meta, coverMediaId: p.mediaId })}>{meta.coverMediaId === p.mediaId ? tx.cover : tx.setCover}</button>
                  <button className="lnk" type="button" onClick={() => setList(list.filter((x) => x.mediaId !== p.mediaId))}>{tx.remove}</button>
                </div>
              </figure>
            ))}
          </div>
          <div style={{ marginTop: 16, display: "flex", gap: 8 }}>
            <Button primary small disabled={busy} onClick={savePhotos}>{tx.savePhotos}</Button>
            <label className="btn sm" style={{ cursor: "pointer" }}>{upBusy ?? tx.uploadNewPhotos}<input type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} /></label>
          </div>
          <h2>{tx.addFromMediaLibrary}</h2>
          <div className="album-lib">
            {lib.filter((m) => !inAlbum.has(m.id)).map((m) => (
              <button key={m.id} type="button" className="album-pick" title={exifSummary(m.exif) || m.title || m.shortId} onClick={() => setList([...list, { mediaId: m.id, caption: null, shortId: m.shortId, exif: m.exif, title: m.title }])}>
                <img src={`/m/${m.shortId}?w=640`} alt="" loading="lazy" />
                <span>+</span>
              </button>
            ))}
          </div>
        </section>
        <aside className="box" style={{ padding: 20, display: "grid", gap: 10, alignContent: "start" }}>
          <b>{tx.albumInfo}</b>
          <label className="fld"><span>{tx.name}</span><input className="input" value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></label>
          <label className="fld"><span>{tx.slug}</span><input className="input" value={meta.slug} onChange={(e) => setMeta({ ...meta, slug: e.target.value })} /></label>
          <label className="fld"><span>{tx.description}</span><textarea className="textarea" value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></label>
          <label className="fld v"><span>{tx.order}</span><input className="input" type="number" value={meta.sort} onChange={(e) => setMeta({ ...meta, sort: Number(e.target.value) })} /></label>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={meta.visibility === "hidden"} onChange={(e) => setMeta({ ...meta, visibility: e.target.checked ? "hidden" : "public" })} /> {tx.hiddenNotShownSite}</label>
          <Button small disabled={busy} onClick={() => run(() => saveAlbum(meta), tx.albumInfoSaved)}>{tx.saveInfo}</Button>
        </aside>
      </div>
    </>
  );
}
