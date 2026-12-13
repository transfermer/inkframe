import tx from "@locale/app/(site)/search/[v]/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SearchPageClient } from "@/components/search/page-client";
import { SiteHeader } from "@/components/site";
import { getNavPagesCached, getSettingsCached } from "@/server/cached";

export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}
export const metadata: Metadata = { title: tx.search, robots: { index: false, follow: true } };

/** Static shell; the query (?q=) is read and executed in the browser. */
export default async function SearchPage({ params }: { params: Promise<{ v: string }> }) {
  if ((await params).v !== "index") notFound();
  const [settings, nav] = await Promise.all([getSettingsCached(), getNavPagesCached()]);
  return (
    <>
      <SiteHeader active="search" navPages={nav} nav={settings.nav} />
      <main className="wrap">
        <header className="sec-h">
          <div className="idx mono">SEARCH</div>
          <h1>{tx.search}</h1>
          <p className="muted">{tx.fullTextIndexQueried}</p>
        </header>
        <SearchPageClient />
      </main>
    </>
  );
}
