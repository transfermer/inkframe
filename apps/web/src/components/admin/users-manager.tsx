"use client";

import { Button, Dot } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { t } from "@/i18n/zh-Hant";
import { PERMISSION_LABELS, PERMISSIONS, ROLES, ROLE_PERMISSIONS, type Role } from "@/lib/rbac";

const ROLE_HINT: Record<Role, string> = {
  admin: "全部權限，含使用者、設定、安全、備份還原與系統診斷",
  editor: "管理所有內容（文章、頁面、媒體、友鏈、作品、相簿）、審核評論、查看統計",
  author: "撰寫、發布與刪除自己的文章，上傳媒體",
  contributor: "撰寫自己的文章草稿，交由編輯發布",
  guest: "以 GitHub 登入的留言者，無後台權限",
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
      if (!r.ok) setErr(r.error ?? "失敗");
      router.refresh();
    });
  return (
    <>
      {err ? <div className="err">{err}</div> : null}
      <table className="tbl">
        <thead><tr><th>使用者</th><th>GitHub</th><th>角色</th><th>狀態</th><th>登入方式</th><th /></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td><b>{u.name}</b>{u.id === meId ? <span className="mono muted">（你）</span> : null}</td>
              <td className="mono">{u.githubLogin ? `@${u.githubLogin}` : "—"}</td>
              <td>
                <select className="select" style={{ width: "auto" }} value={u.role} disabled={pending} onChange={(e) => run(() => setUserRole(u.id, e.target.value as Role))}>
                  {ROLES.map((r) => <option key={r} value={r}>{t.admin.roles[r]}</option>)}
                </select>
              </td>
              <td className="mono"><Dot tone={u.status === "active" ? "on" : "off"} />{u.status === "active" ? "啟用" : u.status === "invited" ? "已邀請" : "停用"}</td>
              <td className="mono">{u.passkeys} 金鑰 · {u.sessions} 工作階段</td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                {u.status === "invited" ? <button className="lnk" onClick={() => run(() => deleteInvite(u.id))}>取消邀請</button> : null}
                {u.status === "active" && u.id !== meId ? <button className="lnk" onClick={() => confirm("停用並登出此使用者？") && run(() => setUserStatus(u.id, "disabled"))}>停用</button> : null}
                {u.status === "disabled" ? <button className="lnk" onClick={() => run(() => setUserStatus(u.id, "active"))}>啟用</button> : null}{" "}
                {u.sessions && u.id !== meId ? <button className="lnk" onClick={() => run(() => revokeUserSessions(u.id))}>登出全部</button> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="two" style={{ marginTop: 28 }}>
        <section className="box" style={{ padding: 16 }}>
          <b>以 GitHub 使用者名稱邀請</b>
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
            <label className="lbl">GitHub 使用者名稱</label>
            <input className="input" name="login" placeholder="octocat" required />
            <label className="lbl">角色</label>
            <select className="select" name="role" defaultValue="author">
              {ROLES.map((r) => <option key={r} value={r}>{t.admin.roles[r]}</option>)}
            </select>
            <p className="help">對方以 GitHub 登入後自動啟用，之後可在「我的帳號」加入通行金鑰。</p>
            <div style={{ marginTop: 12 }}><Button primary small disabled={pending} type="submit">{t.admin.actions.invite}</Button></div>
          </form>
        </section>
        <section className="box" style={{ padding: 16 }}>
          <b>角色說明</b>
          <ul style={{ margin: "8px 0 0 18px", display: "grid", gap: 6, fontSize: 14 }}>
            {ROLES.map((r) => <li key={r}><b>{t.admin.roles[r]}</b>：{ROLE_HINT[r]}</li>)}
          </ul>
          <p className="help">權限在伺服器端逐一檢查（每個 Server Action 與 API），隱藏按鈕只是介面提示。至少保留一位啟用中的管理員。</p>
        </section>
      </div>
      <h2 style={{ marginTop: 32, fontSize: 18 }}>權限矩陣</h2>
      <table className="tbl an-tbl rl-matrix" data-testid="role-matrix">
        <thead><tr><th>權限</th>{ROLES.map((r) => <th key={r}>{t.admin.roles[r]}</th>)}</tr></thead>
        <tbody>
          {PERMISSIONS.map((p) => (
            <tr key={p} data-perm={p}>
              <td>{PERMISSION_LABELS[p]} <span className="mono muted" style={{ textTransform: "none" }}>{p}</span></td>
              {ROLES.map((r) => {
                const y = ROLE_PERMISSIONS[r].includes(p);
                return <td key={r} className={y ? "y" : "n"} data-role={r} aria-label={y ? "允許" : "不允許"}>{y ? "✓" : "—"}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
