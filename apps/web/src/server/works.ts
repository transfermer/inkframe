import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "./db";
import { works, type Work } from "./db/schema";
import type { RepoData } from "./github-sync";

/** Front queries for /works (ISR render only). */
export type PublicWork = Omit<Work, "tags" | "links" | "repoData" | "repoEtag"> & { tags: string[]; links: { label: string; url: string }[]; repoData: RepoData | null };

const parse = <T,>(s: string | null, d: T): T => {
  if (!s) return d;
  try {
    return JSON.parse(s) as T;
  } catch {
    return d;
  }
};

export function toPublicWork(w: Work): PublicWork {
  const { repoEtag: _e, ...rest } = w;
  void _e;
  return { ...rest, tags: parse<string[]>(w.tags, []), links: parse<{ label: string; url: string }[]>(w.links, []), repoData: parse<RepoData | null>(w.repoData, null) };
}

export async function listPublicWorks(limit = 200) {
  const db = await getDb();
  const rows = await db.select().from(works).where(eq(works.status, "published")).orderBy(desc(works.featured), asc(works.sort), desc(works.year), desc(works.id)).limit(limit).all();
  return rows.map(toPublicWork);
}

export async function getPublicWork(slug: string) {
  const db = await getDb();
  const w = await db.select().from(works).where(and(eq(works.slug, slug), eq(works.status, "published"))).get();
  return w ? toPublicWork(w) : null;
}
