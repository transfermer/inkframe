"use client";

import { Logo } from "@inkframe/ui";
import { usePathname } from "next/navigation";
import { t } from "@/i18n/zh-Hant";

type Item = { href?: string; label: string; count?: number; badge?: number; soon?: boolean; perm?: boolean };

export function AdminNav({ counts, user, canUsers, canSettings, canComments, canSecurity }: {
  counts: { posts: number; pages: number; media: number; pending: number; unread: number };
  user: { name: string; role: string };
  canUsers: boolean;
  canSettings: boolean;
  canComments: boolean;
  canSecurity: boolean;
}) {
  const path = usePathname();
  const n = t.admin.nav;
  const groups: { title: string; items: Item[] }[] = [
    {
      title: t.admin.groups.content,
      items: [
        { href: "/admin", label: n.dashboard },
        { href: "/admin/posts", label: n.posts, count: counts.posts },
        { href: "/admin/pages", label: n.pages, count: counts.pages },
        { label: n.works, soon: true },
        { href: "/admin/media", label: n.media, count: counts.media },
        { href: "/admin/taxonomy", label: n.taxonomy },
      ],
    },
    {
      title: t.admin.groups.interact,
      items: [
        { href: "/admin/comments", label: n.comments, badge: counts.pending, perm: canComments },
        { href: "/admin/notifications", label: n.notifications, badge: counts.unread },
        { label: n.links, soon: true },
        { label: n.subscribers, soon: true },
      ],
    },
    {
      title: t.admin.groups.system,
      items: [
        { label: n.analytics, soon: true },
        { href: "/admin/security", label: n.security, perm: canSecurity },
        { label: n.audit, soon: true },
        { label: n.diagnostics, soon: true },
        { href: "/admin/users", label: n.users, perm: canUsers },
        { href: "/admin/settings", label: n.settings, perm: canSettings },
        { href: "/admin/account", label: n.account },
      ],
    },
  ];
  const isOn = (href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));
  return (
    <aside className="adm-nav">
      <Logo as="a" href="/admin" />
      {groups.map((g) => (
        <div key={g.title}>
          <div className="grp mono">{g.title}</div>
          {g.items.map((it) =>
            it.soon || !it.href || it.perm === false ? (
              <div key={it.label} className="it off" aria-disabled title={it.soon ? t.admin.soon : "權限不足"}>
                <span>{it.label}</span>
                {it.soon ? <small>{t.admin.soon}</small> : null}
              </div>
            ) : (
              <a key={it.label} href={it.href} className={`it${isOn(it.href) ? " on" : ""}`}>
                <span>{it.label}</span>
                {it.badge ? <span className="nav-badge" aria-label={`${it.badge} 則未處理`}>{it.badge}</span> : it.count != null ? <b>{it.count}</b> : null}
              </a>
            ),
          )}
        </div>
      ))}
      <div className="me">
        <div style={{ fontWeight: 700 }}>{user.name}</div>
        <div className="mono muted">{t.admin.roles[user.role as keyof typeof t.admin.roles] ?? user.role}</div>
        <div style={{ marginTop: 8, display: "flex", gap: 12 }}>
          <a className="mono" href="/" target="_blank" rel="noreferrer">前台 ↗</a>
          <form action="/admin/logout" method="post" style={{ display: "inline" }}>
            <button className="lnk" type="submit">{t.admin.actions.signOut}</button>
          </form>
        </div>
      </div>
    </aside>
  );
}
