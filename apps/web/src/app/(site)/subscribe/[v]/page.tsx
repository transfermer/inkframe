import tx from "@locale/app/(site)/subscribe/[v]/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site";
import { SubscribeForm, TokenAction } from "@/components/subscribe/form";
import { getNavPagesCached, getSettingsCached } from "@/server/cached";
import { getDb, getEnv } from "@/server/db";
import { categories, tags } from "@/server/db/schema";
import { subscriptionsOn } from "@/server/mail";

export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}
export const metadata: Metadata = { title: tx.subscribe, robots: { index: false, follow: true } };

/** /subscribe (index), /subscribe/confirm, /subscribe/unsubscribe — static shells, no per-request DB work. */
export default async function SubscribePage({ params }: { params: Promise<{ v: string }> }) {
  const v = (await params).v;
  if (!["index", "confirm", "unsubscribe"].includes(v)) notFound();
  const [settings, nav, env] = await Promise.all([getSettingsCached(), getNavPagesCached(), getEnv()]);
  const on = subscriptionsOn(settings, env);
  let cats: { slug: string; name: string }[] = [];
  let tg: { slug: string; name: string }[] = [];
  if (v === "index" && on) {
    const db = await getDb();
    [cats, tg] = await Promise.all([db.select({ slug: categories.slug, name: categories.name }).from(categories).orderBy(categories.sort).limit(50).all(), db.select({ slug: tags.slug, name: tags.name }).from(tags).limit(80).all()]);
  }
  return (
    <>
      <SiteHeader navPages={nav} nav={settings.nav} />
      <main className="wrap">
        <div className="sub-page">
          <div className="mono muted" style={{ marginBottom: 8 }}>SUBSCRIBE</div>
          <h1 style={{ fontSize: 48, fontWeight: 900, letterSpacing: "-.03em", marginBottom: 20 }}>{v === "confirm" ? tx.confirmSubscription : v === "unsubscribe" ? tx.unsubscribe : tx.subscribe}</h1>
          {v === "index" ? (
            <>
              {on ? <SubscribeForm categories={cats} tags={tg} /> : <p className="muted">{tx.emailSubscriptionsNotOpen}</p>}
              <div className="box" style={{ padding: 20, marginTop: 24 }}>
                <b>RSS / JSON Feed</b>
                <p className="help">{tx.wholeSite}<a href="/rss.xml">RSS</a> · <a href="/atom.xml">Atom</a> · <a href="/feed.json">JSON Feed</a>{tx.everyCategoryTagPage} <code>/feed/category/&lt;slug&gt;/rss</code>{tx.text}<code>/feed/tag/&lt;slug&gt;/json</code>{tx.text2}</p>
              </div>
            </>
          ) : (
            <TokenAction kind={v as "confirm" | "unsubscribe"} />
          )}
        </div>
      </main>
    </>
  );
}
