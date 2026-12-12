import "server-only";
import { and, count, desc, eq, inArray, lte, ne, sql } from "drizzle-orm";
import { getDb } from "./db";
import { categories, pages, posts, postTags, tags, users } from "./db/schema";

/** Public read queries. Called only while (re)generating cached pages. */

const publicPost = (now: number) =>
  and(eq(posts.status, "published"), eq(posts.visibility, "public"), lte(posts.publishedAt, now));

export type PostListItem = {
  id: number; title: string; slug: string; excerpt: string | null; publishedAt: number | null;
  tags: { name: string; slug: string }[]; category: { name: string; slug: string } | null;
};

async function attachTags(items: Omit<PostListItem, "tags">[]): Promise<PostListItem[]> {
  if (!items.length) return [];
  const db = await getDb();
  const rows = await db
    .select({ postId: postTags.postId, name: tags.name, slug: tags.slug })
    .from(postTags)
    .innerJoin(tags, eq(tags.id, postTags.tagId))
    .where(inArray(postTags.postId, items.map((i) => i.id)))
    .all();
  return items.map((i) => ({ ...i, tags: rows.filter((r) => r.postId === i.id).map(({ name, slug }) => ({ name, slug })) }));
}

const listCols = {
  id: posts.id, title: posts.title, slug: posts.slug, excerpt: posts.excerpt, publishedAt: posts.publishedAt,
  catName: categories.name, catSlug: categories.slug,
};

type ListRow = { id: number; title: string; slug: string; excerpt: string | null; publishedAt: number | null; catName: string | null; catSlug: string | null };
const toItem = (r: ListRow) => ({
  id: r.id, title: r.title, slug: r.slug, excerpt: r.excerpt, publishedAt: r.publishedAt,
  category: r.catSlug ? { name: r.catName ?? r.catSlug, slug: r.catSlug } : null,
});

export async function listPublishedPosts(opts: { limit: number; offset?: number; categoryId?: number; tagId?: number }) {
  const db = await getDb();
  const now = Date.now();
  const where = [publicPost(now)];
  if (opts.categoryId) where.push(eq(posts.categoryId, opts.categoryId));
  if (opts.tagId) where.push(sql`${posts.id} IN (SELECT post_id FROM post_tags WHERE tag_id = ${opts.tagId})`);
  const rows = await db
    .select(listCols)
    .from(posts)
    .leftJoin(categories, eq(categories.id, posts.categoryId))
    .where(and(...where))
    .orderBy(desc(posts.publishedAt))
    .limit(opts.limit)
    .offset(opts.offset ?? 0)
    .all();
  const total = await db.select({ n: count() }).from(posts).where(and(...where)).get();
  return { items: await attachTags(rows.map(toItem)), total: total?.n ?? 0 };
}

export async function getPublicPost(slug: string) {
  const db = await getDb();
  const row = await db
    .select({ post: posts, catName: categories.name, catSlug: categories.slug, authorName: users.name, authorGithub: users.githubLogin })
    .from(posts)
    .leftJoin(categories, eq(categories.id, posts.categoryId))
    .leftJoin(users, eq(users.id, posts.authorId))
    .where(and(eq(posts.slug, slug), eq(posts.status, "published"), ne(posts.visibility, "private"), lte(posts.publishedAt, Date.now())))
    .get();
  if (!row) return null;
  const tagRows = await db
    .select({ name: tags.name, slug: tags.slug })
    .from(postTags)
    .innerJoin(tags, eq(tags.id, postTags.tagId))
    .where(eq(postTags.postId, row.post.id))
    .all();
  return { ...row.post, category: row.catSlug ? { name: row.catName!, slug: row.catSlug } : null, author: row.authorName, authorGithub: row.authorGithub, tags: tagRows };
}

export async function getPublicPage(slug: string) {
  const db = await getDb();
  return db
    .select()
    .from(pages)
    .where(and(eq(pages.slug, slug), eq(pages.status, "published"), ne(pages.visibility, "private"), lte(pages.publishedAt, Date.now())))
    .get();
}

export async function getNavPages() {
  const db = await getDb();
  return db
    .select({ title: pages.title, slug: pages.slug })
    .from(pages)
    .where(and(eq(pages.status, "published"), eq(pages.showInNav, true), eq(pages.visibility, "public")))
    .orderBy(pages.navOrder)
    .all();
}

export async function getCategoryBySlug(slug: string) {
  const db = await getDb();
  return db.select().from(categories).where(eq(categories.slug, slug)).get();
}

export async function getTagBySlug(slug: string) {
  const db = await getDb();
  return db.select().from(tags).where(eq(tags.slug, slug)).get();
}

export async function listAllPublicUrls() {
  const db = await getDb();
  const now = Date.now();
  const p = await db.select({ slug: posts.slug, updatedAt: posts.updatedAt }).from(posts).where(publicPost(now)).orderBy(desc(posts.publishedAt)).all();
  const pg = await db
    .select({ slug: pages.slug, updatedAt: pages.updatedAt })
    .from(pages)
    .where(and(eq(pages.status, "published"), eq(pages.visibility, "public")))
    .all();
  const cats = await db.select({ slug: categories.slug }).from(categories).all();
  const tg = await db.select({ slug: tags.slug }).from(tags).all();
  return { posts: p, pages: pg, categories: cats, tags: tg };
}

export async function listFeedPosts(limit = 20, filter: { categoryId?: number; tagId?: number } = {}) {
  const db = await getDb();
  const where = [publicPost(Date.now())];
  if (filter.categoryId) where.push(eq(posts.categoryId, filter.categoryId));
  if (filter.tagId) where.push(sql`${posts.id} IN (SELECT post_id FROM post_tags WHERE tag_id = ${filter.tagId})`);
  return db
    .select({ title: posts.title, slug: posts.slug, excerpt: posts.excerpt, hast: posts.hast, publishedAt: posts.publishedAt, updatedAt: posts.updatedAt, author: users.name })
    .from(posts)
    .leftJoin(users, eq(users.id, posts.authorId))
    .where(and(...where))
    .orderBy(desc(posts.publishedAt))
    .limit(limit)
    .all();
}
