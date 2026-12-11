import "server-only";
import type { Element, Root, RootContent } from "hast";
import { and, asc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "./db";
import { pages, posts, postTags, searchDocs, tags, works } from "./db/schema";
import { purgeSearchIndex, SEARCH_SHARD_DOCS } from "./revalidate";

/**
 * Search documents are extracted ONCE, at save/publish time (Server Action or cron),
 * and stored in `search_docs`. The public index (/api/search/meta + /api/search/:n) is an
 * ISR JSON route that only concatenates rows; tokenizing + scoring run in the browser.
 * Worker CPU therefore never scales with the query, and only once per content change
 * with the index size.
 */

const BODY_MAX = 6000;
const HEAD_MAX = 1200;

/** Plain text + headings from sanitized HAST JSON. Code is kept (code terms are searchable). */
export function extractText(hastJson: string | null | undefined) {
  if (!hastJson) return { body: "", headings: "" };
  let tree: Root;
  try {
    tree = JSON.parse(hastJson) as Root;
  } catch {
    return { body: "", headings: "" };
  }
  const body: string[] = [];
  const heads: string[] = [];
  let len = 0;
  const textOf = (n: RootContent | Root): string => {
    if (n.type === "text") return n.value;
    if ("children" in n && n.children) return (n.children as RootContent[]).map(textOf).join("");
    return "";
  };
  const walk = (n: RootContent | Root) => {
    if (len > BODY_MAX) return;
    if (n.type === "text") {
      body.push(n.value);
      len += n.value.length;
      return;
    }
    if (n.type === "element") {
      const el = n as Element;
      if (/^h[1-4]$/.test(el.tagName)) heads.push(textOf(el).trim());
      if (el.tagName.startsWith("mdx-")) {
        // components: index their text props (title, caption, repo …)
        for (const k of ["title", "caption", "repo", "alt", "label"]) {
          const v = el.properties?.[k];
          if (typeof v === "string") body.push(` ${v} `);
        }
      }
      if (["p", "li", "h1", "h2", "h3", "h4", "pre", "blockquote", "tr", "br", "div", "td"].includes(el.tagName)) body.push(" ");
    }
    if ("children" in n && n.children) for (const c of n.children as RootContent[]) walk(c);
  };
  walk(tree);
  return {
    body: body.join("").replace(/\s+/g, " ").trim().slice(0, BODY_MAX),
    headings: heads.filter(Boolean).join(" · ").slice(0, HEAD_MAX),
  };
}

type DocInput = { key: string; kind: string; refId: number; title: string; url: string; tags: string; headings: string; body: string; date: number | null };

async function upsert(d: DocInput) {
  const db = await getDb();
  const values = { ...d, updatedAt: Date.now() };
  await db.insert(searchDocs).values(values).onConflictDoUpdate({ target: searchDocs.key, set: values });
}

async function remove(key: string) {
  const db = await getDb();
  await db.delete(searchDocs).where(eq(searchDocs.key, key));
}

/** Upsert or remove the search doc of one post, based on its current public state. */
export async function syncPostSearch(postId: number, purge = true) {
  const db = await getDb();
  const p = await db.select().from(posts).where(eq(posts.id, postId)).get();
  const key = `post:${postId}`;
  const isPublic = p && !p.deletedAt && p.status === "published" && p.visibility === "public" && (p.publishedAt ?? 0) <= Date.now();
  if (!isPublic) {
    await remove(key);
  } else {
    const tg = await db.select({ name: tags.name }).from(postTags).innerJoin(tags, eq(tags.id, postTags.tagId)).where(eq(postTags.postId, postId)).all();
    const { body, headings } = extractText(p.hast);
    await upsert({ key, kind: "post", refId: p.id, title: p.title, url: `/posts/${p.slug}`, tags: tg.map((t) => t.name).join(" "), headings, body: withExcerpt(p.excerpt, body), date: p.publishedAt });
  }
  if (purge) purgeSearchIndex(await shardCount());
}

/** Prepend the excerpt only when it is not already the opening of the body. */
function withExcerpt(excerpt: string | null, body: string) {
  const e = (excerpt ?? "").trim();
  if (!e || body.includes(e.slice(0, 40))) return body.slice(0, BODY_MAX);
  return `${e} ${body}`.trim().slice(0, BODY_MAX);
}

export async function syncPageSearch(pageId: number, purge = true) {
  const db = await getDb();
  const p = await db.select().from(pages).where(eq(pages.id, pageId)).get();
  const key = `page:${pageId}`;
  if (!p || p.deletedAt || p.status !== "published" || p.visibility !== "public") await remove(key);
  else {
    let text = extractText(p.hast);
    if (p.type === "blocks") text = blocksText(p.source);
    await upsert({ key, kind: "page", refId: p.id, title: p.title, url: `/${p.slug}`, tags: "", headings: text.headings, body: withExcerpt(p.excerpt, text.body), date: p.publishedAt });
  }
  if (purge) purgeSearchIndex(await shardCount());
}

export async function syncWorkSearch(workId: number, purge = true) {
  const db = await getDb();
  const w = await db.select().from(works).where(eq(works.id, workId)).get();
  const key = `work:${workId}`;
  if (!w || w.status !== "published") await remove(key);
  else {
    let tg: string[] = [];
    try {
      tg = JSON.parse(w.tags) as string[];
    } catch {
      tg = [];
    }
    let repoText = "";
    try {
      const rd = w.repoData ? (JSON.parse(w.repoData) as { description?: string; language?: string; topics?: string[] }) : null;
      if (rd) repoText = [w.repo, rd.description, rd.language, ...(rd.topics ?? [])].filter(Boolean).join(" ");
    } catch {
      /* ignore */
    }
    await upsert({ key, kind: "work", refId: w.id, title: w.title, url: `/works/${w.slug}`, tags: tg.join(" "), headings: w.summary ?? "", body: [w.description ?? "", repoText].join(" ").slice(0, BODY_MAX), date: w.updatedAt });
  }
  if (purge) purgeSearchIndex(await shardCount());
}

/** Text of a block page (page builder JSON). */
export function blocksText(source: string) {
  const heads: string[] = [];
  const body: string[] = [];
  try {
    const doc = JSON.parse(source) as { blocks?: { type: string; props?: Record<string, unknown>; hast?: string | null; children?: unknown }[] };
    const visit = (list: unknown) => {
      if (!Array.isArray(list)) return;
      for (const b of list as { type: string; props?: Record<string, unknown>; hast?: string | null; columns?: unknown[] }[]) {
        const pr = b.props ?? {};
        if (typeof pr.title === "string") heads.push(pr.title);
        for (const k of ["subtitle", "text", "label", "caption"]) if (typeof pr[k] === "string") body.push(pr[k] as string);
        if (typeof pr.hast === "string") body.push(extractText(pr.hast).body);
        if (Array.isArray(b.columns)) for (const col of b.columns) visit(col);
      }
    };
    visit(doc.blocks);
  } catch {
    /* ignore */
  }
  return { headings: heads.join(" · ").slice(0, HEAD_MAX), body: body.join(" ").replace(/\s+/g, " ").slice(0, BODY_MAX) };
}

export async function shardCount() {
  const db = await getDb();
  const r = await db.get<{ n: number }>(sql`SELECT count(*) AS n FROM search_docs`);
  return Math.max(1, Math.ceil((r?.n ?? 0) / SEARCH_SHARD_DOCS));
}

export type SearchMeta = { v: 1; generatedAt: number; count: number; shards: number; shardDocs: number };
export type SearchDocOut = { k: string; t: string; u: string; g: string; h: string; b: string; d: number | null };

export async function buildMeta(): Promise<SearchMeta> {
  const db = await getDb();
  const r = await db.get<{ n: number }>(sql`SELECT count(*) AS n FROM search_docs`);
  const count = r?.n ?? 0;
  return { v: 1, generatedAt: Date.now(), count, shards: Math.max(1, Math.ceil(count / SEARCH_SHARD_DOCS)), shardDocs: SEARCH_SHARD_DOCS };
}

export async function buildShard(n: number): Promise<SearchDocOut[]> {
  const db = await getDb();
  const rows = await db.select().from(searchDocs).orderBy(asc(searchDocs.key)).limit(SEARCH_SHARD_DOCS).offset(n * SEARCH_SHARD_DOCS).all();
  return rows.map((r) => ({ k: r.kind, t: r.title, u: r.url, g: r.tags, h: r.headings, b: r.body, d: r.date }));
}

/**
 * Cron backfill: published public posts/pages/works without a doc (e.g. created before
 * Phase 3) get one, a few per tick, so the request path never has to parse HAST.
 */
export async function searchBackfill(limit = 8) {
  const db = await getDb();
  const now = Date.now();
  const missingPosts = await db
    .select({ id: posts.id })
    .from(posts)
    .where(and(eq(posts.status, "published"), eq(posts.visibility, "public"), lte(posts.publishedAt, now), isNull(posts.deletedAt), sql`'post:' || ${posts.id} NOT IN (SELECT key FROM search_docs)`))
    .limit(limit)
    .all();
  const missingPages = await db
    .select({ id: pages.id })
    .from(pages)
    .where(and(eq(pages.status, "published"), eq(pages.visibility, "public"), isNull(pages.deletedAt), sql`'page:' || ${pages.id} NOT IN (SELECT key FROM search_docs)`))
    .limit(limit)
    .all();
  const missingWorks = await db
    .select({ id: works.id })
    .from(works)
    .where(and(eq(works.status, "published"), sql`'work:' || ${works.id} NOT IN (SELECT key FROM search_docs)`))
    .limit(limit)
    .all();
  // stale docs (entity gone / no longer public)
  const stale = await db.all<{ key: string }>(sql`SELECT key FROM search_docs WHERE
      (kind = 'post' AND ref_id NOT IN (SELECT id FROM posts WHERE status = 'published' AND visibility = 'public' AND deleted_at IS NULL))
   OR (kind = 'page' AND ref_id NOT IN (SELECT id FROM pages WHERE status = 'published' AND visibility = 'public' AND deleted_at IS NULL))
   OR (kind = 'work' AND ref_id NOT IN (SELECT id FROM works WHERE status = 'published')) LIMIT 50`);
  for (const p of missingPosts) await syncPostSearch(p.id, false);
  for (const p of missingPages) await syncPageSearch(p.id, false);
  for (const w of missingWorks) await syncWorkSearch(w.id, false);
  if (stale.length) await db.delete(searchDocs).where(inArray(searchDocs.key, stale.map((s) => s.key)));
  const changed = missingPosts.length + missingPages.length + missingWorks.length + stale.length;
  if (changed) purgeSearchIndex(await shardCount());
  return changed;
}

