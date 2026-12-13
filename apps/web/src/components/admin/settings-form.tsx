"use client";

import tx from "@locale/components/admin/settings-form";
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
      setMsg(r.ok ? { ok: true, text: tx.saved + (key === "site" || key === "social" || key === "nav" ? tx.fullSiteMarkedRegeneration : tx.text) } : { ok: false, text: r.error });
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
          <b>{tx.site}</b>
          <label className="lbl">{tx.siteName}</label><input className="input" {...site("title")} />
          <label className="lbl">{tx.urlCanonicalFeedSitemap}</label><input className="input" {...site("url")} placeholder="https://example.com" />
          <label className="lbl">{tx.description}</label><textarea className="textarea" {...site("description")} />
          <label className="lbl">{tx.homeTaglineLineBreaks}</label><textarea className="textarea" {...site("heroTitle")} />
          <label className="lbl">{tx.homeIntro}</label><textarea className="textarea" {...site("heroIntro")} />
          <label className="lbl">{tx.issueNumber}</label><input className="input" {...site("issue")} />
          <label className="lbl">{tx.timeZoneIana}</label><input className="input" {...site("timezone")} />
          <div style={{ marginTop: 14 }}><Button primary small disabled={pending} onClick={() => save("site")}>{tx.saveSiteSettings}</Button></div>
        </section>
        <div style={{ display: "grid", gap: 24, alignContent: "start" }}>
          <section className="box" style={{ padding: 20 }}>
            <b>{tx.social}</b>
            <label className="lbl">GitHub</label><input className="input" {...social("github")} />
            <label className="lbl">X / Twitter</label><input className="input" {...social("twitter")} />
            <label className="lbl">Mastodon</label><input className="input" {...social("mastodon")} />
            <label className="lbl">Email</label><input className="input" {...social("email")} />
            <div style={{ marginTop: 14 }}><Button small disabled={pending} onClick={() => save("social")}>{tx.saveSocial}</Button></div>
          </section>
          <section className="box" style={{ padding: 20 }}>
            <b>{tx.mediaStorage}</b>
            <p className="help">{tx.githubRepoDefaultKeys(platform, envDriver || "github")}</p>
            <label className="lbl">{tx.driver}</label>
            <select className="select" value={s.storage.driver} onChange={(e) => setS({ ...s, storage: { ...s.storage, driver: e.target.value as AllSettings["storage"]["driver"] } })}>
              <option value="">{tx.fromStorageDriverEnv}</option>
              <option value="github">{tx.githubRepoDefault}</option>
              <option value="s3">{tx.s3CompatibleR2B2}</option>
              <option value="local">{tx.localDiskDockerOnly}</option>
              <option value="d1">{tx.databaseBlobDevSmall}</option>
            </select>
            <label className="lbl">{tx.githubOwnerRepoBranch}</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input className="input" placeholder="owner" {...gh("owner")} />
              <input className="input" placeholder="repo" {...gh("repo")} />
              <input className="input" placeholder="main" {...gh("branch")} />
              <input className="input" placeholder="media" {...gh("dir")} />
            </div>
            <label className="lbl">{tx.s3EndpointBucketRegion}</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input className="input" placeholder="https://<id>.r2.cloudflarestorage.com" {...s3("endpoint")} />
              <input className="input" placeholder="bucket" {...s3("bucket")} />
              <input className="input" placeholder="auto" {...s3("region")} />
              <input className="input" placeholder={tx.optionalHttpsCdn} {...s3("publicBaseUrl")} />
            </div>
            <div style={{ marginTop: 14 }}><Button small disabled={pending} onClick={() => save("storage")}>{tx.saveStorageSettings}</Button></div>
          </section>
          <section className="box nav-settings" style={{ padding: 20 }}>
            <b>{tx.siteNavigation}</b>
            <p className="help">{tx.chooseWhatShowsSites}</p>
            {([["works", tx.works], ["photos", tx.albums], ["links", tx.links], ["search", tx.searchK]] as const).map(([k, label]) => (
              <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
                <input type="checkbox" name={`nav-${k}`} checked={s.nav[k]} onChange={(e) => setS({ ...s, nav: { ...s.nav, [k]: e.target.checked } })} /> {label}
              </label>
            ))}
            <div style={{ marginTop: 14 }}><Button small disabled={pending} onClick={() => save("nav")}>{tx.saveNavigation}</Button></div>
          </section>
          <section className="box" style={{ padding: 20 }}>
            <b>{tx.hotlinkProtection}</b>
            <label className="lbl">{tx.allowedReferrerDomainsOne}</label>
            <textarea className="textarea" value={s.media.hotlinkAllow.join("\n")} onChange={(e) => setS({ ...s, media: { ...s.media, hotlinkAllow: e.target.value.split("\n") } })} />
            <label className="fld" style={{ marginTop: 10 }}>
              <span>{tx.allowRequestsWithoutReferer}</span>
              <input type="checkbox" checked={s.media.allowEmptyReferer} onChange={(e) => setS({ ...s, media: { ...s.media, allowEmptyReferer: e.target.checked } })} style={{ flex: "none" }} />
            </label>
            <div style={{ marginTop: 14 }}><Button small disabled={pending} onClick={() => save("media")}>{tx.saveHotlinkProtection}</Button></div>
          </section>
        </div>
      </div>
    </>
  );
}
