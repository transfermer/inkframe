import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SearchPageClient } from "@/components/search/page-client";
import { SiteHeader } from "@/components/site";
import { getNavPagesCached, getSettingsCached } from "@/server/cached";

export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}
export const metadata: Metadata = { title: "搜尋", robots: { index: false, follow: true } };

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
          <h1>搜尋</h1>
          <p className="muted">全文索引在你的瀏覽器裡查詢；支援中文斷詞與程式碼關鍵字（C++、.NET、camelCase、snake_case、node.js）。</p>
        </header>
        <SearchPageClient />
      </main>
    </>
  );
}
