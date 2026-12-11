import "server-only";
import { revalidatePath } from "next/cache";

/**
 * On-demand regeneration, the ONLY way public pages change.
 * revalidatePath("/", "layout") marks every public route (home, archives, feeds,
 * posts) stale in the OpenNext D1 tag cache; each re-renders once on its next hit.
 * Specific paths are added so precise invalidation still happens if the layout tag
 * semantics change.
 */
export function revalidateContent(paths: string[] = []) {
  revalidatePath("/", "layout");
  for (const p of new Set(paths)) {
    try {
      revalidatePath(p);
    } catch {
      /* ignore invalid paths */
    }
  }
}

export const FEED_PATHS = ["/feed/rss", "/feed/atom", "/feed/json", "/feed/sitemap", "/page/1"];

/** Search index (ISR JSON shards under /api/search/*). Purged with every content change. */
export const SEARCH_SHARD_DOCS = 120;
export function purgeSearchIndex(shards = 8) {
  for (const p of ["/api/search/meta", ...Array.from({ length: Math.max(1, shards) + 1 }, (_, i) => `/api/search/${i}`)]) {
    try {
      revalidatePath(p);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Section-scoped regeneration for Phase 3 collections. Only the section pages (and block
 * pages that embed that section) are marked stale — posts and the rest of the site keep
 * their cache. Used for friend-link status changes, GitHub repo sync, works and albums.
 */
export async function revalidateSection(kind: "links" | "works" | "photos" | "posts", paths: string[] = []) {
  const base = kind === "links" ? ["/links/index"] : kind === "works" ? ["/works/index"] : kind === "photos" ? ["/photos/index"] : [];
  const all = new Set([...base, ...paths]);
  try {
    const { getDb } = await import("./db");
    const { sql } = await import("drizzle-orm");
    const db = await getDb();
    const needle = `%"type":"${kind}"%`;
    const rows = await db.all<{ slug: string }>(sql`SELECT slug FROM pages WHERE type = 'blocks' AND status = 'published' AND deleted_at IS NULL AND source LIKE ${needle} LIMIT 50`);
    for (const r of rows) all.add(`/${r.slug}`);
  } catch (e) {
    console.error("[revalidateSection]", e);
  }
  for (const p of all) {
    try {
      revalidatePath(p);
    } catch {
      /* ignore */
    }
  }
}
