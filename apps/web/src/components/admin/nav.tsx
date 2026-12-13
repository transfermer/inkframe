"use client";

import tx from "@locale/components/admin/nav";
import { Logo } from "@inkframe/ui";
import { usePathname } from "next/navigation";
import t from "@locale/common";

type Item = { href?: string; label: string; count?: number; badge?: number; soon?: boolean; perm?: boolean };

export type NavPerms = { users: boolean; settings: boolean; comments: boolean; security: boolean; links: boolean; works: boolean; photos: boolean; audit: boolean; subscribers: boolean; analytics: boolean; diagnostics: boolean; backup: boolean };

export function AdminNav({ counts, user, perms }: {
  counts: { posts: number; pages: number; media: number; pending: number; unread: number; works: number; links: number; down: number; trash: number; subscribers: number };
  user: { name: string; role: string };
  perms: NavPerms;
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
        { href: "/admin/works", label: n.works, count: counts.works, perm: perms.works },
        { href: "/admin/media", label: n.media, count: counts.media },
        { href: "/admin/photos", label: n.photos, perm: perms.photos },
        { href: "/admin/taxonomy", label: n.taxonomy },
      ],
    },
    {
      title: t.admin.groups.interact,
      items: [
        { href: "/admin/comments", label: n.comments, badge: counts.pending, perm: perms.comments },
        { href: "/admin/notifications", label: n.notifications, badge: counts.unread },
        { href: "/admin/links", label: n.links, count: counts.links, badge: counts.down, perm: perms.links },
        { href: "/admin/subscribers", label: n.subscribers, count: counts.subscribers, perm: perms.subscribers },
      ],
    },
    {
      title: t.admin.groups.system,
      items: [
        { href: "/admin/analytics", label: n.analytics, perm: perms.analytics },
        { href: "/admin/security", label: n.security, perm: perms.security },
        { href: "/admin/audit", label: n.audit, perm: perms.audit },
        { href: "/admin/trash", label: n.trash, count: counts.trash },
        { href: "/admin/backup", label: n.backup, perm: perms.backup },
        { href: "/admin/diagnostics", label: n.diagnostics, perm: perms.diagnostics },
        { href: "/admin/users", label: n.users, perm: perms.users },
        { href: "/admin/settings", label: n.settings, perm: perms.settings },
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
              <div key={it.label} className="it off" aria-disabled title={it.soon ? t.admin.soon : tx.permissionDenied}>
                <span>{it.label}</span>
                {it.soon ? <small>{t.admin.soon}</small> : null}
              </div>
            ) : (
              <a key={it.label} href={it.href} className={`it${isOn(it.href) ? " on" : ""}`}>
                <span>{it.label}</span>
                {it.badge ? <span className="nav-badge" aria-label={tx.pending(it.badge)}>{it.badge}</span> : it.count != null ? <b>{it.count}</b> : null}
              </a>
            ),
          )}
        </div>
      ))}
      <div className="me">
        <div style={{ fontWeight: 700 }}>{user.name}</div>
        <div className="mono muted">{t.admin.roles[user.role as keyof typeof t.admin.roles] ?? user.role}</div>
        <div style={{ marginTop: 8, display: "flex", gap: 12 }}>
          <a className="mono" href="/" target="_blank" rel="noreferrer">{tx.site}</a>
          <form action="/admin/logout" method="post" style={{ display: "inline" }}>
            <button className="lnk" type="submit">{t.admin.actions.signOut}</button>
          </form>
        </div>
      </div>
    </aside>
  );
}
