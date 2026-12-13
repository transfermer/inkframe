"use client";

import tx from "@locale/components/admin/users-manager";
import { Button, Dot } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import t from "@locale/common";
import { PERMISSION_LABELS, PERMISSIONS, ROLES, ROLE_PERMISSIONS, type Role } from "@/lib/rbac";

const ROLE_HINT: Record<Role, string> = {
  admin: tx.allPermissionsIncludingUsers,
  editor: tx.managesAllContentPosts,
  author: tx.writesPublishesDeletesTheir,
  contributor: tx.writesDraftsTheirOwn,
  guest: tx.commentersSignedGithubNo,
};
import { deleteInvite, inviteUser, revokeUserSessions, setUserRole, setUserStatus } from "@/server/actions/users";

type U = { id: string; name: string; githubLogin: string | null; role: Role; status: string; lastLoginAt: number | null; passkeys: number; sessions: number };

export function UsersManager({ users, meId }: { users: U[]; meId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (!r.ok) setErr(r.error ?? tx.failed);
      router.refresh();
    });
  return (
    <>
      {err ? <div className="err">{err}</div> : null}
      <table className="tbl">
        <thead><tr><th>{tx.user}</th><th>GitHub</th><th>{tx.role}</th><th>{tx.status}</th><th>{tx.sign}</th><th /></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td><b>{u.name}</b>{u.id === meId ? <span className="mono muted">{tx.you}</span> : null}</td>
              <td className="mono">{u.githubLogin ? `@${u.githubLogin}` : "—"}</td>
              <td>
                <select className="select" style={{ width: "auto" }} value={u.role} disabled={pending} onChange={(e) => run(() => setUserRole(u.id, e.target.value as Role))}>
                  {ROLES.map((r) => <option key={r} value={r}>{t.admin.roles[r]}</option>)}
                </select>
              </td>
              <td className="mono"><Dot tone={u.status === "active" ? "on" : "off"} />{u.status === "active" ? tx.active : u.status === "invited" ? tx.invited : tx.disabled}</td>
              <td className="mono">{u.passkeys} {tx.keysSessions(u.sessions)}</td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                {u.status === "invited" ? <button className="lnk" onClick={() => run(() => deleteInvite(u.id))}>{tx.cancelInvite}</button> : null}
                {u.status === "active" && u.id !== meId ? <button className="lnk" onClick={() => confirm(tx.disableUserSignThem) && run(() => setUserStatus(u.id, "disabled"))}>{tx.disabled}</button> : null}
                {u.status === "disabled" ? <button className="lnk" onClick={() => run(() => setUserStatus(u.id, "active"))}>{tx.active}</button> : null}{" "}
                {u.sessions && u.id !== meId ? <button className="lnk" onClick={() => run(() => revokeUserSessions(u.id))}>{tx.signOutEverywhere}</button> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="two" style={{ marginTop: 28 }}>
        <section className="box" style={{ padding: 16 }}>
          <b>{tx.inviteGithubUsername}</b>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const form = e.currentTarget;
              run(async () => {
                const r = await inviteUser({ githubLogin: String(f.get("login")), role: String(f.get("role")) as Role });
                if (r.ok) form.reset();
                return r;
              });
            }}
          >
            <label className="lbl">{tx.githubUsername}</label>
            <input className="input" name="login" placeholder="octocat" required />
            <label className="lbl">{tx.role}</label>
            <select className="select" name="role" defaultValue="author">
              {ROLES.map((r) => <option key={r} value={r}>{t.admin.roles[r]}</option>)}
            </select>
            <p className="help">{tx.theyBecomeActiveAfter}</p>
            <div style={{ marginTop: 12 }}><Button primary small disabled={pending} type="submit">{t.admin.actions.invite}</Button></div>
          </form>
        </section>
        <section className="box" style={{ padding: 16 }}>
          <b>{tx.roles}</b>
          <ul style={{ margin: "8px 0 0 18px", display: "grid", gap: 6, fontSize: 14 }}>
            {ROLES.map((r) => <li key={r}><b>{t.admin.roles[r]}</b>{tx.text}{ROLE_HINT[r]}</li>)}
          </ul>
          <p className="help">{tx.permissionsCheckedOneOne}</p>
        </section>
      </div>
      <h2 style={{ marginTop: 32, fontSize: 18 }}>{tx.permissionMatrix}</h2>
      <table className="tbl an-tbl rl-matrix" data-testid="role-matrix">
        <thead><tr><th>{tx.permission}</th>{ROLES.map((r) => <th key={r}>{t.admin.roles[r]}</th>)}</tr></thead>
        <tbody>
          {PERMISSIONS.map((p) => (
            <tr key={p} data-perm={p}>
              <td>{PERMISSION_LABELS[p]} <span className="mono muted" style={{ textTransform: "none" }}>{p}</span></td>
              {ROLES.map((r) => {
                const y = ROLE_PERMISSIONS[r].includes(p);
                return <td key={r} className={y ? "y" : "n"} data-role={r} aria-label={y ? tx.allowed : tx.notAllowed}>{y ? "✓" : "—"}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
