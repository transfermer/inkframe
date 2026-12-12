import "server-only";
import { and, asc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { getDb, getEnv } from "./db";
import { categories, mailCampaigns, mailDaily, posts, postTags, subscribers, tags, type Subscriber } from "./db/schema";
import { outbound } from "./outbound";
import type { AppEnv } from "./platform/types";
import { getSettings, type AllSettings } from "./settings";

/**
 * Email via Resend (https://resend.com/docs/api-reference). Requires RESEND_API_KEY and
 * RESEND_FROM (a sender on a domain verified in Resend — *.workers.dev cannot be verified).
 * Without both, every mail feature is off and the subscribe form is hidden.
 *
 * Free tier: 100 mails/day, 3,000/month → `subscribe.dailyCap` (default 90) and
 * `subscribe.monthlyCap`; mails over the cap wait for the next cron tick on a later day.
 * Counting is per UTC day in `mail_daily` (one upsert per send call).
 */

export type MailConfig = { key: string; from: string; base: string };

export function mailConfig(env: AppEnv): MailConfig | null {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM) return null;
  return { key: env.RESEND_API_KEY, from: env.RESEND_FROM, base: (env.RESEND_API_BASE || "https://api.resend.com").replace(/\/$/, "") };
}

export function subscriptionsOn(settings: AllSettings, env: AppEnv) {
  return !!mailConfig(env) && settings.subscribe.enabled;
}

const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

export async function quota(settings: AllSettings, today = day()) {
  const db = await getDb();
  const r = await db.get<{ d: number | null; m: number | null }>(
    sql`SELECT (SELECT count FROM mail_daily WHERE day = ${today}) AS d, (SELECT sum(count) FROM mail_daily WHERE day LIKE ${today.slice(0, 7) + "%"}) AS m`,
  );
  const sentToday = r?.d ?? 0;
  const sentMonth = r?.m ?? 0;
  const left = Math.max(0, Math.min(settings.subscribe.dailyCap - sentToday, settings.subscribe.monthlyCap - sentMonth));
  return { sentToday, sentMonth, left };
}

async function bump(n: number, d = day()) {
  if (n <= 0) return;
  const db = await getDb();
  await db.insert(mailDaily).values({ day: d, count: n }).onConflictDoUpdate({ target: mailDaily.day, set: { count: sql`${mailDaily.count} + ${n}` } });
}

export type OutMail = { to: string; subject: string; html: string; text: string; headers?: Record<string, string> };

/** One Resend call (single or batch ≤ 100). Counts toward the daily cap only on success. */
export async function sendMails(cfg: MailConfig, env: AppEnv, mails: OutMail[], idempotencyKey?: string, countDay?: string) {
  if (!mails.length) return { ok: true as const, ids: [] as string[] };
  const one = mails.length === 1;
  const payload = mails.map((m) => ({ from: cfg.from, to: [m.to], subject: m.subject, html: m.html, text: m.text, ...(m.headers ? { headers: m.headers } : {}) }));
  const res = await outbound(
    `${cfg.base}${one ? "/emails" : "/emails/batch"}`,
    {
      method: "POST",
      timeoutMs: 10_000,
      headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", "User-Agent": "INKFRAME", ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey.slice(0, 256) } : {}) },
      body: JSON.stringify(one ? payload[0] : payload),
    },
    env,
  );
  const text = await res.text();
  if (!res.ok) return { ok: false as const, status: res.status, error: text.slice(0, 200) };
  await bump(mails.length, countDay);
  return { ok: true as const, ids: [] as string[] };
}

// ── templates (inline styles; neo-brutalist, no remote assets) ─────────────────

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(site: string, body: string, footer: string) {
  return `<!doctype html><html lang="zh-Hant"><body style="margin:0;background:#F2F1EC;font-family:Inter,'Noto Sans TC',system-ui,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:2px solid #111;box-shadow:4px 4px 0 #111">
<tr><td style="padding:18px 24px;border-bottom:2px solid #111;font-weight:900;font-size:18px;letter-spacing:-.01em">${esc(site)}<span style="color:#E4002B">.</span></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.7">${body}</td></tr>
<tr><td style="padding:14px 24px;border-top:2px solid #111;font-size:12px;color:#6B6B66;font-family:'JetBrains Mono',monospace">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

const btn = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border:2px solid #111">${esc(label)}</a>`;

export function unsubscribeUrls(base: string, token: string) {
  return { page: `${base}/subscribe/unsubscribe?t=${token}`, oneClick: `${base}/api/subscribe/unsubscribe?t=${token}` };
}

/** RFC 2369 + RFC 8058 one-click headers. */
export function listHeaders(base: string, token: string) {
  return { "List-Unsubscribe": `<${unsubscribeUrls(base, token).oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

export function confirmMail(site: string, base: string, s: Pick<Subscriber, "email" | "token">): OutMail {
  const url = `${base}/subscribe/confirm?t=${s.token}`;
  return {
    to: s.email,
    subject: `請確認訂閱 ${site}`,
    html: layout(site, `<p style="margin:0 0 16px">你（或某人）用這個信箱訂閱了 <b>${esc(site)}</b> 的新文章通知。</p><p style="margin:0 0 20px">${btn(url, "確認訂閱 →")}</p><p style="margin:0;color:#6B6B66;font-size:13px">如果不是你本人，忽略這封信即可，我們不會再寄任何信給你。</p>`, `連結：${esc(url)}`),
    text: `你（或某人）用這個信箱訂閱了 ${site} 的新文章通知。\n\n確認訂閱：${url}\n\n如果不是你本人，忽略這封信即可。`,
    headers: listHeaders(base, s.token),
  };
}

export function postMail(site: string, base: string, p: { title: string; slug: string; excerpt: string | null }, s: Pick<Subscriber, "email" | "token">): OutMail {
  const url = `${base}/posts/${encodeURIComponent(p.slug)}`;
  const un = unsubscribeUrls(base, s.token).page;
  return {
    to: s.email,
    subject: `${p.title} — ${site}`,
    html: layout(site, `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;color:#6B6B66;margin-bottom:8px">新文章</div><h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;font-weight:900">${esc(p.title)}</h1>${p.excerpt ? `<p style="margin:0 0 20px">${esc(p.excerpt)}</p>` : ""}<p style="margin:0">${btn(url, "閱讀全文 →")}</p>`, `不想再收到？<a href="${esc(un)}" style="color:#111">取消訂閱</a>`),
    text: `${p.title}\n\n${p.excerpt ?? ""}\n\n閱讀全文：${url}\n\n取消訂閱：${un}`,
    headers: listHeaders(base, s.token),
  };
}

export function ownerCommentMail(site: string, base: string, to: string, items: { title: string; body?: string | null; link?: string | null }[]): OutMail {
  const list = items.slice(0, 10).map((i) => `<li style="margin-bottom:10px"><b>${esc(i.title)}</b>${i.body ? `<br><span style="color:#444">${esc(i.body.slice(0, 200))}</span>` : ""}</li>`).join("");
  return {
    to,
    subject: `${site}：${items.length} 則留言待審核`,
    html: layout(site, `<p style="margin:0 0 12px">有新的留言等待審核：</p><ul style="padding-left:18px;margin:0 0 20px">${list}</ul><p style="margin:0">${btn(`${base}/admin/comments?status=pending`, "前往審核 →")}</p>`, "此通知可在 後台 → 訂閱者 → 站長通知 關閉"),
    text: `${items.length} 則留言待審核：\n${items.map((i) => `- ${i.title}`).join("\n")}\n\n${base}/admin/comments?status=pending`,
  };
}

// ── scope matching ───────────────────────────────────────────────────────────

export type Scope = { all: boolean; categories: string[]; tags: string[] };
export function parseScope(s: string | null): Scope {
  try {
    const v = JSON.parse(s ?? "") as Partial<Scope>;
    const cats = Array.isArray(v.categories) ? v.categories.filter((x): x is string => typeof x === "string").slice(0, 50) : [];
    const tg = Array.isArray(v.tags) ? v.tags.filter((x): x is string => typeof x === "string").slice(0, 50) : [];
    return { all: v.all !== false || (!cats.length && !tg.length), categories: cats, tags: tg };
  } catch {
    return { all: true, categories: [], tags: [] };
  }
}
export function scopeMatches(scope: Scope, post: { category: string | null; tags: string[] }) {
  if (scope.all) return true;
  if (post.category && scope.categories.includes(post.category)) return true;
  return post.tags.some((t) => scope.tags.includes(t));
}

// ── campaigns ────────────────────────────────────────────────────────────────

/** Called when a post goes public for the first time. One campaign per post, ever. */
export async function enqueuePostMail(postId: number) {
  const [settings, env] = await Promise.all([getSettings(), getEnv()]);
  if (!subscriptionsOn(settings, env)) return false;
  const db = await getDb();
  const p = await db.select({ status: posts.status, visibility: posts.visibility, publishedAt: posts.publishedAt }).from(posts).where(eq(posts.id, postId)).get();
  if (!p || p.status !== "published" || p.visibility !== "public") return false;
  // old posts re-published later do not mail everyone again
  if (p.publishedAt && p.publishedAt < Date.now() - 3 * 86_400_000) return false;
  const r = await db.insert(mailCampaigns).values({ postId, createdAt: Date.now() }).onConflictDoNothing().returning({ id: mailCampaigns.id }).all();
  return r.length > 0;
}

async function siteInfo(settings: AllSettings, env: AppEnv) {
  return { site: settings.site.title, base: (settings.site.url || env.SITE_URL || "http://localhost:3000").replace(/\/$/, "") };
}

/**
 * Cron job: (1) confirmation mails not sent yet (cap reached when they subscribed),
 * (2) active campaigns in batches (Resend batch API, ≤ batchSize per call, ≤ 3 calls per tick).
 */
export async function runMailJobs(settings: AllSettings, opts: { maxCalls?: number; day?: string } = {}) {
  const env = await getEnv();
  const cfg = mailConfig(env);
  if (!cfg || !settings.subscribe.enabled) return { skipped: "not configured" };
  const db = await getDb();
  const { site, base } = await siteInfo(settings, env);
  const today = opts.day && /^\d{4}-\d{2}-\d{2}$/.test(opts.day) ? opts.day : day();
  let { left } = await quota(settings, today);
  let calls = 0;
  const maxCalls = opts.maxCalls ?? 3;
  const out = { confirmations: 0, sent: 0, campaignsDone: 0, left, deferred: false };

  // (1) pending confirmations without a sent mail
  if (left > 0) {
    const pend = await db.select().from(subscribers).where(and(eq(subscribers.status, "pending"), isNull(subscribers.confirmSentAt))).orderBy(asc(subscribers.id)).limit(Math.min(left, settings.subscribe.batchSize)).all();
    if (pend.length && calls < maxCalls) {
      calls++;
      const r = await sendMails(cfg, env, pend.map((s) => confirmMail(site, base, s)), `confirm-${pend.map((s) => s.id).join("-").slice(0, 200)}`, today);
      if (r.ok) {
        const now = Date.now();
        for (const s of pend) await db.update(subscribers).set({ confirmSentAt: now }).where(eq(subscribers.id, s.id));
        left -= pend.length;
        out.confirmations = pend.length;
      }
    }
  }

  // (2) campaigns
  const camps = await db.select().from(mailCampaigns).where(eq(mailCampaigns.status, "active")).orderBy(asc(mailCampaigns.id)).limit(5).all();
  for (const c of camps) {
    const post = await db
      .select({ title: posts.title, slug: posts.slug, excerpt: posts.excerpt, status: posts.status, visibility: posts.visibility, deletedAt: posts.deletedAt, cat: categories.slug })
      .from(posts)
      .leftJoin(categories, eq(categories.id, posts.categoryId))
      .where(eq(posts.id, c.postId))
      .get();
    if (!post || post.status !== "published" || post.visibility !== "public" || post.deletedAt) {
      await db.update(mailCampaigns).set({ status: "cancelled", finishedAt: Date.now(), lastError: "文章已不公開" }).where(eq(mailCampaigns.id, c.id));
      continue;
    }
    const postTagSlugs = (await db.select({ slug: tags.slug }).from(postTags).innerJoin(tags, eq(tags.id, postTags.tagId)).where(eq(postTags.postId, c.postId)).all()).map((t) => t.slug);
    let cursor = c.cursor;
    let sent = c.sent;
    let finished = false;
    while (calls < maxCalls) {
      if (left <= 0) {
        out.deferred = true;
        break;
      }
      const room = Math.min(left, settings.subscribe.batchSize, 100);
      const rows = await db.select().from(subscribers).where(and(eq(subscribers.status, "confirmed"), gt(subscribers.id, cursor))).orderBy(asc(subscribers.id)).limit(200).all();
      if (!rows.length) {
        finished = true;
        break;
      }
      const batch: Subscriber[] = [];
      let nextCursor = cursor;
      for (const s of rows) {
        if (batch.length >= room) break;
        nextCursor = s.id;
        if (scopeMatches(parseScope(s.scope), { category: post.cat, tags: postTagSlugs })) batch.push(s);
      }
      if (!batch.length) {
        cursor = nextCursor;
        if (rows.length < 200 && nextCursor === rows[rows.length - 1].id) finished = true;
        if (finished) break;
        continue;
      }
      calls++;
      const r = await sendMails(cfg, env, batch.map((s) => postMail(site, base, post, s)), `camp-${c.id}-${cursor}-${nextCursor}`, today);
      if (!r.ok) {
        await db.update(mailCampaigns).set({ failed: c.failed + 1, lastError: `${r.status} ${r.error}`.slice(0, 300), cursor, sent }).where(eq(mailCampaigns.id, c.id));
        return { ...out, error: r.error };
      }
      const now = Date.now();
      for (const s of batch) await db.update(subscribers).set({ lastSentAt: now, sentCount: s.sentCount + 1 }).where(eq(subscribers.id, s.id));
      left -= batch.length;
      sent += batch.length;
      out.sent += batch.length;
      cursor = nextCursor;
    }
    await db.update(mailCampaigns).set({ cursor, sent, ...(finished ? { status: "done" as const, finishedAt: Date.now() } : {}) }).where(eq(mailCampaigns.id, c.id));
    if (finished) out.campaignsDone++;
    if (calls >= maxCalls || left <= 0) break;
  }
  out.left = left;
  return out;
}

/** Hourly: drop never-confirmed subscriptions older than 7 days (their email is not kept). */
export async function subscriberCleanup() {
  const db = await getDb();
  await db.delete(subscribers).where(and(eq(subscribers.status, "pending"), lt(subscribers.createdAt, Date.now() - 7 * 86_400_000)));
}
