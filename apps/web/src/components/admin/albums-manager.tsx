"use client";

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
          <h2 style={{ marginTop: 0 }}>新增相簿</h2>
          <form className="box album-form" style={{ padding: 16, display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); run(() => saveAlbum(form), `已建立相簿「${form.title}」`, (d) => { router.push(`/admin/photos/${(d as { id: number }).id}`); }); }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label className="fld"><span>名稱</span><input className="input" name="title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
              <label className="fld"><span>網址代稱</span><input className="input" name="slug" placeholder="（自動）" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} /></label>
            </div>
            <label className="fld"><span>描述</span><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
            <div><Button small primary type="submit" disabled={busy}>建立</Button></div>
          </form>
        </section>
        {canSettings ? (
          <section>
            <h2 style={{ marginTop: 0 }}>隱私</h2>
            <div className="box" style={{ padding: 16 }}>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={gps} onChange={(e) => setGps(e.target.checked)} /> 上傳時保留 GPS 位置（預設關閉）</label>
              <p className="help">圖片在瀏覽器重新編碼為 WebP，檔案本身不含任何中繼資料；此設定只決定資料庫是否保存經緯度並在 Exif 面板顯示。</p>
              <Button small disabled={busy} onClick={() => run(() => saveSettingsAction("photos", { keepGps: gps }), "已儲存")}>儲存</Button>
            </div>
          </section>
        ) : null}
      </div>
      <div className="mgrid" style={{ marginTop: 24 }}>
        {rows.map((a) => (
          <div className="mcard" key={a.id} data-album={a.slug}>
            <a className="th" href={`/admin/photos/${a.id}`}>
              {a.cover ? <img src={`/m/${a.cover}?w=640`} alt="" loading="lazy" /> : <span className="muted mono">尚無相片</span>}
            </a>
            <div className="mbody">
              <a href={`/admin/photos/${a.id}`}><b>{a.title}</b></a>
              <div className="mono muted">/photos/{a.slug} · {a.count} 張{a.visibility === "hidden" ? " · 隱藏" : ""}</div>
            </div>
            <div className="mfoot">
              <a className="lnk" href={`/admin/photos/${a.id}`}>編輯</a>
              <button className="lnk" disabled={busy} onClick={() => confirm(`刪除相簿「${a.title}」？相片仍保留在媒體庫（可從回收桶還原）。`) && run(() => deleteAlbum(a.id), "已移至回收桶")}>刪除</button>
            </div>
          </div>
        ))}
        {!rows.length ? <p className="muted">還沒有相簿。</p> : null}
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
  const savePhotos = () => run(() => setAlbumPhotos(album.id, list.map((p) => ({ mediaId: p.mediaId, caption: p.caption }))), `已儲存 ${list.length} 張相片`);

  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      {error ? <div className="err">{error}</div> : null}
      <div className="two">
        <section>
          <h2 style={{ marginTop: 0 }}>相片（{list.length}）· 拖曳排序</h2>
          <div className="album-grid">
            {list.map((p, i) => (
              <figure key={p.mediaId} className={`album-it${meta.coverMediaId === p.mediaId ? " cover" : ""}`} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag != null) move(drag, i); setDrag(null); }}>
                <img src={`/m/${p.shortId}?w=640`} alt="" loading="lazy" />
                <input className="input" placeholder="說明" value={p.caption ?? ""} onChange={(e) => setList(list.map((x) => (x.mediaId === p.mediaId ? { ...x, caption: e.target.value } : x)))} />
                <figcaption className="mono muted">{exifSummary(p.exif) || "無 Exif"}</figcaption>
                <div className="album-acts">
                  <button className="lnk" type="button" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="往前">←</button>
                  <button className="lnk" type="button" disabled={i === list.length - 1} onClick={() => move(i, i + 1)} aria-label="往後">→</button>
                  <button className="lnk" type="button" onClick={() => setMeta({ ...meta, coverMediaId: p.mediaId })}>{meta.coverMediaId === p.mediaId ? "封面 ✓" : "設為封面"}</button>
                  <button className="lnk" type="button" onClick={() => setList(list.filter((x) => x.mediaId !== p.mediaId))}>移除</button>
                </div>
              </figure>
            ))}
          </div>
          <div style={{ marginTop: 16, display: "flex", gap: 8 }}>
            <Button primary small disabled={busy} onClick={savePhotos}>儲存相片</Button>
            <label className="btn sm" style={{ cursor: "pointer" }}>{upBusy ?? "上傳新相片"}<input type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} /></label>
          </div>
          <h2>從媒體庫加入</h2>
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
          <b>相簿資訊</b>
          <label className="fld"><span>名稱</span><input className="input" value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></label>
          <label className="fld"><span>網址代稱</span><input className="input" value={meta.slug} onChange={(e) => setMeta({ ...meta, slug: e.target.value })} /></label>
          <label className="fld"><span>描述</span><textarea className="textarea" value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></label>
          <label className="fld v"><span>排序</span><input className="input" type="number" value={meta.sort} onChange={(e) => setMeta({ ...meta, sort: Number(e.target.value) })} /></label>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={meta.visibility === "hidden"} onChange={(e) => setMeta({ ...meta, visibility: e.target.checked ? "hidden" : "public" })} /> 隱藏（不在前台顯示）</label>
          <Button small disabled={busy} onClick={() => run(() => saveAlbum(meta), "已儲存相簿資訊")}>儲存資訊</Button>
        </aside>
      </div>
    </>
  );
}
