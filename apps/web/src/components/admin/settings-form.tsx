"use client";

import { Button } from "@inkframe/ui";
import { useState, useTransition } from "react";
import { saveSettingsAction } from "@/server/actions/settings";
import type { AllSettings } from "@/server/settings";

export function SettingsForm({ initial, envDriver, platform }: { initial: AllSettings; envDriver: string; platform: string }) {
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = <K extends keyof AllSettings>(key: K) =>
    start(async () => {
      const r = await saveSettingsAction(key, s[key]);
      setMsg(r.ok ? { ok: true, text: "已儲存" + (key === "site" || key === "social" || key === "nav" ? "，全站已標記重新生成。" : "。") } : { ok: false, text: r.error });
    });
  const site = (k: keyof AllSettings["site"]) => ({ value: s.site[k], onChange: (e: { target: { value: string } }) => setS({ ...s, site: { ...s.site, [k]: e.target.value } }) });
  const social = (k: keyof AllSettings["social"]) => ({ value: s.social[k], onChange: (e: { target: { value: string } }) => setS({ ...s, social: { ...s.social, [k]: e.target.value } }) });
  const gh = (k: keyof AllSettings["storage"]["github"]) => ({ value: s.storage.github[k], onChange: (e: { target: { value: string } }) => setS({ ...s, storage: { ...s.storage, github: { ...s.storage.github, [k]: e.target.value } } }) });
  const s3 = (k: keyof AllSettings["storage"]["s3"]) => ({ value: s.storage.s3[k], onChange: (e: { target: { value: string } }) => setS({ ...s, storage: { ...s.storage, s3: { ...s.storage.s3, [k]: e.target.value } } }) });
  return (
    <>
      {msg ? <div className={msg.ok ? "ok" : "err"}>{msg.text}</div> : null}
      <div className="two">
        <section className="box" style={{ padding: 20 }}>
          <b>網站</b>
          <label className="lbl">網站名稱</label><input className="input" {...site("title")} />
          <label className="lbl">網址（canonical / feed / sitemap）</label><input className="input" {...site("url")} placeholder="https://example.com" />
          <label className="lbl">描述</label><textarea className="textarea" {...site("description")} />
          <label className="lbl">首頁標語（換行分段）</label><textarea className="textarea" {...site("heroTitle")} />
          <label className="lbl">首頁介紹</label><textarea className="textarea" {...site("heroIntro")} />
          <label className="lbl">期號</label><input className="input" {...site("issue")} />
          <label className="lbl">時區（IANA）</label><input className="input" {...site("timezone")} />
          <div style={{ marginTop: 14 }}><Button primary small disabled={pending} onClick={() => save("site")}>儲存網站設定</Button></div>
        </section>
        <div style={{ display: "grid", gap: 24, alignContent: "start" }}>
          <section className="box" style={{ padding: 20 }}>
            <b>社群</b>
            <label className="lbl">GitHub</label><input className="input" {...social("github")} />
            <label className="lbl">X / Twitter</label><input className="input" {...social("twitter")} />
            <label className="lbl">Mastodon</label><input className="input" {...social("mastodon")} />
            <label className="lbl">Email</label><input className="input" {...social("email")} />
            <div style={{ marginTop: 14 }}><Button small disabled={pending} onClick={() => save("social")}>儲存社群</Button></div>
          </section>
          <section className="box" style={{ padding: 20 }}>
            <b>媒體儲存</b>
            <p className="help">預設為 GitHub repo。金鑰只放在環境變數（GITHUB_STORAGE_TOKEN / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY），不存資料庫。執行平台：{platform}；環境變數預設：{envDriver || "github"}。</p>
            <label className="lbl">驅動</label>
            <select className="select" value={s.storage.driver} onChange={(e) => setS({ ...s, storage: { ...s.storage, driver: e.target.value as AllSettings["storage"]["driver"] } })}>
              <option value="">（依環境變數 STORAGE_DRIVER）</option>
              <option value="github">GitHub repo（預設）</option>
              <option value="s3">S3 相容（R2 / B2 / OSS / MinIO）</option>
              <option value="local">本機磁碟（僅 Docker）</option>
              <option value="d1">資料庫 blob（開發 / 小型站）</option>
            </select>
            <label className="lbl">GitHub owner / repo / branch / 目錄</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input className="input" placeholder="owner" {...gh("owner")} />
              <input className="input" placeholder="repo" {...gh("repo")} />
              <input className="input" placeholder="main" {...gh("branch")} />
              <input className="input" placeholder="media" {...gh("dir")} />
            </div>
            <label className="lbl">S3 endpoint / bucket / region / 公開網址</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input className="input" placeholder="https://<id>.r2.cloudflarestorage.com" {...s3("endpoint")} />
              <input className="input" placeholder="bucket" {...s3("bucket")} />
              <input className="input" placeholder="auto" {...s3("region")} />
              <input className="input" placeholder="（選填）https://cdn…" {...s3("publicBaseUrl")} />
            </div>
            <div style={{ marginTop: 14 }}><Button small disabled={pending} onClick={() => save("storage")}>儲存儲存設定</Button></div>
          </section>
          <section className="box nav-settings" style={{ padding: 20 }}>
            <b>前台導覽</b>
            <p className="help">勾選要在網站頂部導覽列顯示的項目（儲存後全站重新生成）。頁面可在「頁面」中設定「顯示於導覽列」。</p>
            {([["works", "作品"], ["photos", "相簿"], ["links", "友鏈"], ["search", "搜尋（⌘K）"]] as const).map(([k, label]) => (
              <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
                <input type="checkbox" name={`nav-${k}`} checked={s.nav[k]} onChange={(e) => setS({ ...s, nav: { ...s.nav, [k]: e.target.checked } })} /> {label}
              </label>
            ))}
            <div style={{ marginTop: 14 }}><Button small disabled={pending} onClick={() => save("nav")}>儲存導覽</Button></div>
          </section>
          <section className="box" style={{ padding: 20 }}>
            <b>防盜連</b>
            <label className="lbl">允許的來源網域（每行一個，可用 *.example.com）</label>
            <textarea className="textarea" value={s.media.hotlinkAllow.join("\n")} onChange={(e) => setS({ ...s, media: { ...s.media, hotlinkAllow: e.target.value.split("\n") } })} />
            <label className="fld" style={{ marginTop: 10 }}>
              <span>允許無 Referer（直接開啟、RSS 閱讀器）</span>
              <input type="checkbox" checked={s.media.allowEmptyReferer} onChange={(e) => setS({ ...s, media: { ...s.media, allowEmptyReferer: e.target.checked } })} style={{ flex: "none" }} />
            </label>
            <div style={{ marginTop: 14 }}><Button small disabled={pending} onClick={() => save("media")}>儲存防盜連</Button></div>
          </section>
        </div>
      </div>
    </>
  );
}
