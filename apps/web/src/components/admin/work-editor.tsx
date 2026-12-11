"use client";

import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteWork, saveWork, syncWorksNow, type WorkInput } from "@/server/actions/works";
import type { PublicWork } from "@/server/works";
import { MediaPicker } from "./media-picker";

export function WorksSyncButton({ ids }: { ids: number[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  if (!ids.length) return null;
  return (
    <>
      {msg ? <span className="mono muted">{msg}</span> : null}
      <Button small disabled={busy} onClick={() => start(async () => {
        const r = await syncWorksNow(ids.slice(0, 20));
        setMsg(r.ok ? `已同步 ${r.data.synced}，變更 ${r.data.changed}` : r.error);
        router.refresh();
      })}>立即同步 GitHub</Button>
    </>
  );
}

export function WorkEditor({ initial }: { initial: PublicWork | null }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [picker, setPicker] = useState(false);
  const [w, setW] = useState<WorkInput>(() => ({
    id: initial?.id, title: initial?.title ?? "", slug: initial?.slug ?? "", summary: initial?.summary ?? "", description: initial?.description ?? "",
    cover: initial?.cover ?? "", tags: initial?.tags ?? [], links: initial?.links?.length ? initial.links : [{ label: "", url: "" }], repo: initial?.repo ?? "",
    status: initial?.status ?? "draft", featured: initial?.featured ?? false, sort: initial?.sort ?? 0, year: initial?.year ?? new Date().getFullYear(),
  }));
  const f = (k: "title" | "slug" | "summary" | "description" | "cover" | "repo") => ({ value: String(w[k] ?? ""), onChange: (e: { target: { value: string } }) => setW({ ...w, [k]: e.target.value }) });
  const save = (status: "draft" | "published") =>
    start(async () => {
      setMsg(null);
      const r = await saveWork({ ...w, status, links: w.links.filter((l) => l.url.trim()) });
      if (!r.ok) return setMsg({ tone: "err", text: r.error });
      setMsg({ tone: "ok", text: status === "published" ? "已發布作品" : "已儲存草稿" });
      if (!w.id) router.push(`/admin/works/${r.data.id}`);
      else router.refresh();
    });
  const rd = initial?.repoData;
  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div className="two work-ed">
        <section className="box" style={{ padding: 20, display: "grid", gap: 10 }}>
          <label className="fld"><span>標題</span><input className="input" name="title" {...f("title")} /></label>
          <label className="fld"><span>網址代稱</span><input className="input" name="slug" placeholder="（依標題自動產生）" {...f("slug")} /></label>
          <label className="fld"><span>一句話簡介</span><input className="input" name="summary" {...f("summary")} /></label>
          <label className="fld"><span>說明（段落以空行分隔，支援連結）</span><textarea className="textarea" name="description" rows={8} {...f("description")} /></label>
          <label className="fld"><span>標籤（逗號分隔）</span><input className="input" name="tags" value={w.tags.join(", ")} onChange={(e) => setW({ ...w, tags: e.target.value.split(/[,，]/).map((s) => s.trim()) })} /></label>
          <div>
            <span className="lbl" style={{ display: "block", marginBottom: 6 }}>連結</span>
            {w.links.map((l, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "140px 1fr auto", gap: 6, marginBottom: 6 }}>
                <input className="input" placeholder="名稱（Demo）" value={l.label} onChange={(e) => setW({ ...w, links: w.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                <input className="input" placeholder="https://" value={l.url} onChange={(e) => setW({ ...w, links: w.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />
                <button className="lnk" type="button" onClick={() => setW({ ...w, links: w.links.filter((_, j) => j !== i) })}>移除</button>
              </div>
            ))}
            <button className="lnk" type="button" onClick={() => setW({ ...w, links: [...w.links, { label: "", url: "" }] })}>+ 新增連結</button>
          </div>
        </section>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <section className="box" style={{ padding: 20, display: "grid", gap: 10 }}>
            <b>發布</b>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Button small disabled={busy} onClick={() => save("draft")}>{w.status === "published" ? "轉為草稿" : "儲存草稿"}</Button>
              <Button small primary disabled={busy} onClick={() => save("published")}>{w.status === "published" ? "更新 →" : "發布 →"}</Button>
              {w.id ? <Button small ghost disabled={busy} onClick={() => confirm("移至回收桶？") && start(async () => { const r = await deleteWork(w.id!); if (r.ok) router.push("/admin/works"); else setMsg({ tone: "err", text: r.error }); })}>刪除</Button> : null}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label className="fld v"><span>年份</span><input className="input" type="number" value={w.year ?? ""} onChange={(e) => setW({ ...w, year: e.target.value ? Number(e.target.value) : null })} /></label>
              <label className="fld v"><span>排序</span><input className="input" type="number" value={w.sort ?? 0} onChange={(e) => setW({ ...w, sort: Number(e.target.value) })} /></label>
            </div>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={!!w.featured} onChange={(e) => setW({ ...w, featured: e.target.checked })} /> 精選（排在最前）</label>
          </section>
          <section className="box" style={{ padding: 20, display: "grid", gap: 10 }}>
            <b>封面</b>
            {w.cover ? <img src={w.cover} alt="" style={{ width: "100%", border: "2px solid var(--ink)" }} /> : null}
            <div style={{ display: "flex", gap: 8 }}>
              <input className="input" placeholder="/m/… 或 https://" {...f("cover")} />
              <Button small type="button" onClick={() => setPicker(true)}>選擇</Button>
            </div>
          </section>
          <section className="box" style={{ padding: 20, display: "grid", gap: 10 }}>
            <b>GitHub repo</b>
            <input className="input" name="repo" placeholder="owner/name" {...f("repo")} />
            {rd ? (
              <div className="repo-card mini">
                <div className="mono">★ {rd.stars} · ⑂ {rd.forks}{rd.language ? ` · ${rd.language}` : ""}</div>
                {rd.description ? <p>{rd.description}</p> : null}
                {rd.topics.length ? <div className="mono muted">{rd.topics.join(" · ")}</div> : null}
              </div>
            ) : null}
            {initial?.repoError ? <div className="err">{initial.repoError}</div> : null}
            <p className="help" style={{ margin: 0 }}>綁定後立即同步一次，之後由排程更新。未設定 GITHUB_SYNC_TOKEN 時使用公開 API（每小時 60 次）。</p>
          </section>
        </div>
      </div>
      {picker ? <MediaPicker onClose={(r) => { setPicker(false); if (r) setW({ ...w, cover: `/m/${r.shortId}?w=1280` }); }} /> : null}
    </>
  );
}
