"use client";

import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deletePasskey, passkeyRegisterOptions, passkeyRegisterVerify } from "@/server/actions/auth";
import { revokeSession, revokeUserSessions, updateProfile } from "@/server/actions/users";

type Pk = { id: string; name: string | null; createdAt: number; lastUsedAt: number | null; deviceType: string | null; backedUp: boolean };
type Sess = { id: string; createdAt: number; lastSeenAt: number; userAgent: string | null; ip: string | null; method: string | null; current: boolean };

const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString("zh-Hant", { hour12: false }) : "—");
function ua(s: string | null) {
  if (!s) return "未知裝置";
  const os = /Mac OS X/.test(s) ? "macOS" : /Windows/.test(s) ? "Windows" : /iPhone|iPad/.test(s) ? "iOS" : /Android/.test(s) ? "Android" : /Linux/.test(s) ? "Linux" : "其他";
  const br = /Edg\//.test(s) ? "Edge" : /Chrome\//.test(s) ? "Chrome" : /Firefox\//.test(s) ? "Firefox" : /Safari\//.test(s) ? "Safari" : "瀏覽器";
  return `${br} · ${os}`;
}

export function AccountPanel({ me, passkeys, sessions, githubConfigured, userId }: { me: { name: string; email: string | null; githubLogin: string | null; githubLinked: boolean }; passkeys: Pk[]; sessions: Sess[]; githubConfigured: boolean; userId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const done = (r: { ok: boolean; error?: string }, okText: string) => {
    setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error ?? "失敗" });
    router.refresh();
  };

  async function addPasskey() {
    setMsg(null);
    const opt = await passkeyRegisterOptions();
    if (!opt.ok) return setMsg({ ok: false, text: opt.error });
    try {
      const { startRegistration } = await import("@simplewebauthn/browser");
      const resp = await startRegistration({ optionsJSON: opt.data });
      const name = prompt("為這把通行金鑰命名（例如：MacBook Touch ID）", "通行金鑰") ?? undefined;
      done(await passkeyRegisterVerify(resp, name), "已新增通行金鑰。");
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? `已取消或失敗：${e.message}` : "已取消" });
    }
  }

  return (
    <>
      {msg ? <div className={msg.ok ? "ok" : "err"}>{msg.text}</div> : null}
      <div className="two">
        <section className="box" style={{ padding: 20 }}>
          <b>個人資料</b>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              start(async () => done(await updateProfile({ name: String(f.get("name")), email: String(f.get("email") || "") }), "已更新。"));
            }}
          >
            <label className="lbl">顯示名稱</label>
            <input className="input" name="name" defaultValue={me.name} />
            <label className="lbl">Email（選填）</label>
            <input className="input" name="email" type="email" defaultValue={me.email ?? ""} />
            <div style={{ marginTop: 12 }}><Button small disabled={pending} type="submit">儲存</Button></div>
          </form>
          <h2>GitHub</h2>
          {me.githubLinked ? (
            <p>已綁定 <b>@{me.githubLogin}</b>，可用 GitHub 登入。</p>
          ) : githubConfigured ? (
            <a className="btn sm" href="/auth/github?mode=link">綁定 GitHub 帳號</a>
          ) : (
            <p className="help">伺服器尚未設定 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET。</p>
          )}
        </section>
        <section className="box" style={{ padding: 20 }}>
          <b>通行金鑰（Passkeys）</b>
          <p className="help">不儲存密碼。以裝置上的生物辨識或 PIN 登入；伺服器只驗證簽章。</p>
          <table className="tbl" style={{ marginTop: 12 }}>
            <tbody>
              {passkeys.map((p) => (
                <tr key={p.id}>
                  <td><b>{p.name}</b><div className="mono muted">{p.backedUp ? "已同步" : "單一裝置"} · 最後使用 {when(p.lastUsedAt)}</div></td>
                  <td style={{ textAlign: "right" }}><button className="lnk" onClick={() => confirm("移除這把通行金鑰？") && start(async () => done(await deletePasskey(p.id), "已移除。"))}>移除</button></td>
                </tr>
              ))}
              {!passkeys.length ? <tr><td className="muted">尚未設定通行金鑰</td></tr> : null}
            </tbody>
          </table>
          <div style={{ marginTop: 12 }}><Button primary small onClick={addPasskey} disabled={pending}>+ 新增通行金鑰</Button></div>
        </section>
      </div>
      <h2>登入中的工作階段</h2>
      <table className="tbl">
        <thead><tr><th>裝置</th><th>方式</th><th>IP</th><th>建立</th><th>最後活動</th><th /></tr></thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id}>
              <td>{ua(s.userAgent)}{s.current ? <span className="mono"> · 目前</span> : null}</td>
              <td className="mono">{s.method ?? "—"}</td>
              <td className="mono">{s.ip ?? "—"}</td>
              <td className="mono">{when(s.createdAt)}</td>
              <td className="mono">{when(s.lastSeenAt)}</td>
              <td style={{ textAlign: "right" }}>{s.current ? null : <button className="lnk" onClick={() => start(async () => done(await revokeSession(s.id), "已撤銷。"))}>撤銷</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {sessions.length > 1 ? <div style={{ marginTop: 12 }}><Button small onClick={() => start(async () => done(await revokeUserSessions(userId), "其他裝置已登出。"))}>登出其他所有裝置</Button></div> : null}
    </>
  );
}
