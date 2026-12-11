import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PhotoWall } from "@/components/photos/wall";
import { SiteHeader } from "@/components/site";
import { getNavPagesCached, getSettingsCached, siteBaseUrl } from "@/server/cached";
import { listPhotos, listPublicAlbums } from "@/server/photos";

export const dynamicParams = true;
export async function generateStaticParams() {
  return [];
}
type Props = { params: Promise<{ album: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = decodeURIComponent((await params).album);
  const base = await siteBaseUrl();
  if (slug === "index") return { title: "相簿", alternates: { canonical: `${base}/photos` } };
  const { album } = await listPhotos(slug, 1);
  return album ? { title: album.title, description: album.description ?? undefined, alternates: { canonical: `${base}/photos/${album.slug}` } } : { title: "找不到相簿" };
}

/** /photos (all public albums) and /photos/:album — ISR, regenerated when an album changes. */
export default async function PhotosPage({ params }: Props) {
  const slug = decodeURIComponent((await params).album);
  const [settings, nav, albums] = await Promise.all([getSettingsCached(), getNavPagesCached(), listPublicAlbums()]);
  const { album, photos } = await listPhotos(slug === "index" ? undefined : slug);
  if (slug !== "index" && !album) notFound();
  return (
    <>
      <SiteHeader active="photos" navPages={nav} nav={settings.nav} />
      <main className="wrap">
        <header className="sec-h">
          <div className="idx mono">PHOTOS · {photos.length}</div>
          <h1>{album ? album.title : "相簿"}</h1>
          {album?.description ? <p className="muted">{album.description}</p> : null}
        </header>
        {albums.length > 1 || album ? (
          <nav className="album-chips" aria-label="相簿">
            <a href="/photos" className={!album ? "on" : undefined}>全部</a>
            {albums.map((a) => <a key={a.slug} href={`/photos/${a.slug}`} className={album?.slug === a.slug ? "on" : undefined}>{a.title} <span className="mono">{a.count}</span></a>)}
          </nav>
        ) : null}
        {photos.length ? <PhotoWall photos={photos} tz={settings.site.timezone} /> : <div className="empty">還沒有相片。</div>}
      </main>
    </>
  );
}
