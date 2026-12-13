"use client";

import { LANG_TAG } from "@/i18n/locale";
import tx from "@locale/components/admin/account-panel";
import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deletePasskey, passkeyRegisterOptions, passkeyRegisterVerify } from "@/server/actions/auth";
import { revokeSession, revokeUserSessions, updateProfile } from "@/server/actions/users";

type Pk = { id: string; name: string | null; createdAt: number; lastUsedAt: number | null; deviceType: string | null; backedUp: boolean };
type Sess = { id: string; createdAt: number; lastSeenAt: number; userAgent: string | null; ip: string | null; method: string | null; current: boolean };

const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString(LANG_TAG, { hour12: false }) : "—");
function ua(s: string | null) {
  if (!s) return tx.unknownDevice;
  const os = /Mac OS X/.test(s) ? "macOS" : /Windows/.test(s) ? "Windows" : /iPhone|iPad/.test(s) ? "iOS" : /Android/.test(s) ? "Android" : /Linux/.test(s) ? "Linux" : tx.other;
  const br = /Edg\//.test(s) ? "Edge" : /Chrome\//.test(s) ? "Chrome" : /Firefox\//.test(s) ? "Firefox" : /Safari\//.test(s) ? "Safari" : tx.browser;
  return `${br} · ${os}`;
}

export function AccountPanel({ me, passkeys, sessions, githubConfigured, userId }: { me: { name: string; email: string | null; githubLogin: string | null; githubLinked: boolean }; passkeys: Pk[]; sessions: Sess[]; githubConfigured: boolean; userId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const done = (r: { ok: boolean; error?: string }, okText: string) => {
    setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error ?? tx.failed });
    router.refresh();
  };

  async function addPasskey() {
    setMsg(null);
    const opt = await passkeyRegisterOptions();
    if (!opt.ok) return setMsg({ ok: false, text: opt.error });
    try {
      const { startRegistration } = await import("@simplewebauthn/browser");
      const resp = await startRegistration({ optionsJSON: opt.data });
      const name = prompt(tx.namePasskeyEG, tx.passkey) ?? undefined;
      done(await passkeyRegisterVerify(resp, name), tx.passkeyAdded);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? tx.cancelledFailed(e.message) : tx.cancelled });
    }
  }

  return (
    <>
      {msg ? <div className={msg.ok ? "ok" : "err"}>{msg.text}</div> : null}
      <div className="two">
        <section className="box" style={{ padding: 20 }}>
          <b>{tx.profile}</b>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              start(async () => done(await updateProfile({ name: String(f.get("name")), email: String(f.get("email") || "") }), tx.updated));
            }}
          >
            <label className="lbl">{tx.displayName}</label>
            <input className="input" name="name" defaultValue={me.name} />
            <label className="lbl">{tx.emailOptional}</label>
            <input className="input" name="email" type="email" defaultValue={me.email ?? ""} />
            <div style={{ marginTop: 12 }}><Button small disabled={pending} type="submit">{tx.save}</Button></div>
          </form>
          <h2>GitHub</h2>
          {me.githubLinked ? (
            <p>{tx.linked} <b>@{me.githubLogin}</b>{tx.signGithub}</p>
          ) : githubConfigured ? (
            <a className="btn sm" href="/auth/github?mode=link">{tx.linkGithubAccount}</a>
          ) : (
            <p className="help">{tx.githubClientIdGithub}</p>
          )}
        </section>
        <section className="box" style={{ padding: 20 }}>
          <b>{tx.passkeys}</b>
          <p className="help">{tx.noPasswordsStoredSign}</p>
          <table className="tbl" style={{ marginTop: 12 }}>
            <tbody>
              {passkeys.map((p) => (
                <tr key={p.id}>
                  <td><b>{p.name}</b><div className="mono muted">{p.backedUp ? tx.synced : tx.singleDevice} {tx.lastUsed} {when(p.lastUsedAt)}</div></td>
                  <td style={{ textAlign: "right" }}><button className="lnk" onClick={() => confirm(tx.removePasskey) && start(async () => done(await deletePasskey(p.id), tx.removed))}>{tx.remove}</button></td>
                </tr>
              ))}
              {!passkeys.length ? <tr><td className="muted">{tx.noPasskeysYet}</td></tr> : null}
            </tbody>
          </table>
          <div style={{ marginTop: 12 }}><Button primary small onClick={addPasskey} disabled={pending}>{tx.addPasskey}</Button></div>
        </section>
      </div>
      <h2>{tx.activeSessions}</h2>
      <table className="tbl">
        <thead><tr><th>{tx.device}</th><th>{tx.method}</th><th>IP</th><th>{tx.created}</th><th>{tx.lastActive}</th><th /></tr></thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id}>
              <td>{ua(s.userAgent)}{s.current ? <span className="mono"> {tx.current}</span> : null}</td>
              <td className="mono">{s.method ?? "—"}</td>
              <td className="mono">{s.ip ?? "—"}</td>
              <td className="mono">{when(s.createdAt)}</td>
              <td className="mono">{when(s.lastSeenAt)}</td>
              <td style={{ textAlign: "right" }}>{s.current ? null : <button className="lnk" onClick={() => start(async () => done(await revokeSession(s.id), tx.revoked))}>{tx.revoke}</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {sessions.length > 1 ? <div style={{ marginTop: 12 }}><Button small onClick={() => start(async () => done(await revokeUserSessions(userId), tx.otherDevicesSignedOut))}>{tx.signOutAllOther}</Button></div> : null}
    </>
  );
}
