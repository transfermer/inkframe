import tx from "@locale/app/me/page";
import { Logo } from "@inkframe/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NotificationsList } from "@/components/notifications-list";
import { isStaff } from "@/lib/rbac";
import { getCurrentUser } from "@/server/auth/session";
import { listNotifications } from "@/server/notifications-query";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: tx.myNotifications, robots: { index: false, follow: false } };

/** Registered guests (GitHub) land here: their notifications (replies, moderation results). */
export default async function MePage() {
  const u = await getCurrentUser();
  if (!u) redirect("/");
  if (isStaff(u.role)) redirect("/admin/notifications");
  const [rows, s] = await Promise.all([listNotifications(u.id), getSettings()]);
  return (
    <div className="wrap" style={{ maxWidth: 880, padding: "40px 40px 64px" }}>
      <Logo as="a" href="/" />
      <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "28px 0 20px" }}>
        {u.avatarUrl ? <img className="cm-av" src={u.avatarUrl} alt="" width={44} height={44} style={{ width: 44, height: 44 }} /> : null}
        <div>
          <h1 style={{ fontSize: 32, fontWeight: 900, letterSpacing: "-.02em", lineHeight: 1.1 }}>{u.name}</h1>
          <div className="mono muted">{tx.guestAccount}{u.githubLogin ? ` · @${u.githubLogin}` : ""}</div>
        </div>
        <form action="/admin/logout" method="post" style={{ marginLeft: "auto" }}>
          <input type="hidden" name="next" value="/" />
          <button className="btn sm" type="submit">{tx.signOut}</button>
        </form>
      </div>
      <NotificationsList rows={rows} tz={s.site.timezone} />
    </div>
  );
}
