import tx from "@locale/app/admin/subscribers/page";
import { and, desc, eq, like, sql, type SQL } from "drizzle-orm";
import { Top } from "@/components/admin/top";
import { SubscribersManager } from "@/components/admin/subscribers-manager";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getDb, getEnv } from "@/server/db";
import { mailCampaigns, posts, subscribers } from "@/server/db/schema";
import { mailConfig, quota } from "@/server/mail";
import { getSettings } from "@/server/settings";

const STATUS = ["confirmed", "pending", "unsubscribed"] as const;

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const user = await requireUserPage();
  if (!can(user.role, "subscribers.manage")) return <div className="adm-body"><div className="err">{tx.permissionDeniedSubscriberManagement}</div></div>;
  const sp = await searchParams;
  const status = STATUS.includes(sp.status as (typeof STATUS)[number]) ? (sp.status as (typeof STATUS)[number]) : null;
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 100);
  const conds: SQL[] = [];
  if (status) conds.push(eq(subscribers.status, status));
  if (q) conds.push(like(subscribers.email, `%${q.replace(/[%_\\]/g, (c) => "\\" + c)}%`));
  const db = await getDb();
  const [settings, env] = await Promise.all([getSettings(), getEnv()]);
  const [rows, counts, q2, camps] = await Promise.all([
    db
      .select({ id: subscribers.id, email: subscribers.email, status: subscribers.status, scope: subscribers.scope, createdAt: subscribers.createdAt, confirmedAt: subscribers.confirmedAt, unsubscribedAt: subscribers.unsubscribedAt, lastSentAt: subscribers.lastSentAt, sentCount: subscribers.sentCount, confirmSentAt: subscribers.confirmSentAt })
      .from(subscribers)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(subscribers.id))
      .limit(300)
      .all(),
    db.get<{ confirmed: number; pending: number; unsubscribed: number }>(
      sql`SELECT sum(status = 'confirmed') AS confirmed, sum(status = 'pending') AS pending, sum(status = 'unsubscribed') AS unsubscribed FROM subscribers`,
    ),
    quota(settings),
    db
      .select({ id: mailCampaigns.id, postId: mailCampaigns.postId, status: mailCampaigns.status, sent: mailCampaigns.sent, failed: mailCampaigns.failed, lastError: mailCampaigns.lastError, createdAt: mailCampaigns.createdAt, finishedAt: mailCampaigns.finishedAt, title: posts.title, slug: posts.slug })
      .from(mailCampaigns)
      .leftJoin(posts, eq(posts.id, mailCampaigns.postId))
      .orderBy(desc(mailCampaigns.id))
      .limit(20)
      .all(),
  ]);
  const c = { confirmed: counts?.confirmed ?? 0, pending: counts?.pending ?? 0, unsubscribed: counts?.unsubscribed ?? 0 };
  const configured = !!mailConfig(env);
  const qs = (s: string | null) => `/admin/subscribers${s || q ? "?" : ""}${[s ? `status=${s}` : "", q ? `q=${encodeURIComponent(q)}` : ""].filter(Boolean).join("&")}`;
  return (
    <>
      <Top crumb={`${t.admin.groups.interact} / ${t.admin.nav.subscribers}`}>
        <a className="btn sm" href={`/admin/subscribers/export${status ? `?status=${status}` : ""}`} download>{tx.exportCsv}</a>
        <a className="mono" href="/subscribe" target="_blank" rel="noreferrer">{tx.siteSubscribe}</a>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.subscribers}</h1>
        {!configured ? (
          <div className="warn" role="status" style={{ marginBottom: 16 }}>
            {tx.mailServiceNotConfigured} <code>RESEND_API_KEY</code> {tx.and} <code>RESEND_FROM</code>{tx.senderAddressMustOwn}
          </div>
        ) : !settings.subscribe.enabled ? (
          <div className="warn" role="status" style={{ marginBottom: 16 }}>{tx.emailSubscriptionsTurnedOff}</div>
        ) : null}
        <div className="stats">
          <div className="stat"><div className="v">{c.confirmed}</div><div className="k">{tx.confirmed}</div></div>
          <div className="stat"><div className="v">{c.pending}</div><div className="k">{tx.pending}</div></div>
          <div className="stat"><div className="v">{c.unsubscribed}</div><div className="k">{tx.unsubscribed}</div></div>
          <div className="stat" data-testid="sent-today"><div className="v">{q2.sentToday}<small className="muted"> / {settings.subscribe.dailyCap}</small></div><div className="k">{tx.sentTodayUtc}</div></div>
          <div className="stat" data-testid="sent-month"><div className="v">{q2.sentMonth}<small className="muted"> / {settings.subscribe.monthlyCap}</small></div><div className="k">{tx.sentMonth}</div></div>
        </div>
        <div className="seg" style={{ margin: "16px 0" }}>
          <a href={qs(null)} className={!status ? "on" : undefined}>{tx.all}</a>
          <a href={qs("confirmed")} className={status === "confirmed" ? "on" : undefined}>{tx.confirmed}</a>
          <a href={qs("pending")} className={status === "pending" ? "on" : undefined}>{tx.pending}</a>
          <a href={qs("unsubscribed")} className={status === "unsubscribed" ? "on" : undefined}>{tx.unsubscribed}</a>
        </div>
        <SubscribersManager
          rows={rows}
          campaigns={camps}
          q={q}
          status={status}
          tz={settings.site.timezone}
          sub={settings.subscribe}
          notify={settings.notify}
          canSettings={can(user.role, "settings.manage")}
        />
      </div>
    </>
  );
}
