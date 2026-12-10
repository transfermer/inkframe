"use server";

import { and, eq, ne } from "drizzle-orm";
import { isValidSlug, slugify } from "@/lib/slug";
import { requirePermission } from "../auth/session";
import { checkSource, prepareHast, writeRevision } from "../content";
import { getDb } from "../db";
import { pages, postRevisions } from "../db/schema";
import { FEED_PATHS, revalidateContent } from "../revalidate";
import { act, UserError } from "./_util";

export type PageInput = {
  id?: number;
  title: string;
  slug: string;
  type: "mdx" | "markdown" | "html";
  source: string;
  hast: string | null;
  excerpt?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  ogImage?: string | null;
  visibility: "public" | "unlisted" | "private";
  showInNav: boolean;
  navOrder: number;
  intent: "autosave" | "save" | "publish" | "unpublish";
};

const RESERVED = new Set(["admin", "posts", "page", "category", "tag", "feed", "m", "login", "setup", "auth", "api", "_next"]);

export async function savePage(input: PageInput) {
  return act(async () => {
    const user = await requirePermission("page.manage");
    const db = await getDb();
    checkSource(input.source);
    const now = Date.now();
    const slug = slugify(input.slug || input.title);
    if (!slug || !isValidSlug(slug) || RESERVED.has(slug)) throw new UserError("網址不可用（保留字或格式錯誤）");
    const dup = await db
      .select({ id: pages.id })
      .from(pages)
      .where(input.id ? and(eq(pages.slug, slug), ne(pages.id, input.id)) : eq(pages.slug, slug))
      .get();
    if (dup) throw new UserError("網址已被其他頁面使用");
    const hast = prepareHast(input.hast);
    const existing = input.id ? await db.select().from(pages).where(eq(pages.id, input.id)).get() : undefined;
    if (input.id && !existing) throw new UserError("找不到頁面");

    if (existing && existing.status !== "draft" && input.intent === "autosave") {
      const version = await writeRevision({ entityType: "page", entityId: existing.id, title: input.title, source: input.source, hast, kind: "autosave", authorId: user.id });
      return { id: existing.id, slug: existing.slug, status: existing.status, version, updatedAt: now };
    }

    let status = existing?.status ?? "draft";
    let publishedAt = existing?.publishedAt ?? null;
    if (input.intent === "publish") {
      status = "published";
      publishedAt = publishedAt ?? now;
    } else if (input.intent === "unpublish") status = "draft";

    const values = {
      title: input.title.trim().slice(0, 200) || "未命名頁面",
      slug,
      type: input.type,
      source: input.source,
      hast,
      excerpt: input.excerpt?.slice(0, 300) || null,
      seoTitle: input.seoTitle || null,
      seoDescription: input.seoDescription || null,
      ogImage: input.ogImage || null,
      visibility: input.visibility,
      showInNav: !!input.showInNav,
      navOrder: Number(input.navOrder) || 0,
      status,
      publishedAt,
      updatedAt: now,
    } as const;
    let id: number;
    if (existing) {
      await db.update(pages).set(values).where(eq(pages.id, existing.id));
      id = existing.id;
    } else {
      id = (await db.insert(pages).values({ ...values, authorId: user.id, createdAt: now }).returning({ id: pages.id }).get()).id;
    }
    const version = await writeRevision({
      entityType: "page", entityId: id, title: values.title, source: input.source, hast,
      kind: input.intent === "publish" ? "publish" : input.intent === "autosave" ? "autosave" : "manual", authorId: user.id,
    });
    if (existing?.status === "published" || status === "published") revalidateContent([`/${slug}`, existing ? `/${existing.slug}` : "", ...FEED_PATHS].filter(Boolean));
    return { id, slug, status, version, updatedAt: now };
  });
}

export async function deletePage(id: number) {
  return act(async () => {
    await requirePermission("page.manage");
    const db = await getDb();
    const p = await db.select().from(pages).where(eq(pages.id, id)).get();
    if (!p) throw new UserError("找不到頁面");
    await db.delete(postRevisions).where(and(eq(postRevisions.entityType, "page"), eq(postRevisions.entityId, id)));
    await db.delete(pages).where(eq(pages.id, id));
    if (p.status === "published") revalidateContent([`/${p.slug}`, ...FEED_PATHS]);
    return null;
  });
}

export async function restorePageRevision(revisionId: number) {
  return act(async () => {
    const user = await requirePermission("page.manage");
    const db = await getDb();
    const r = await db.select().from(postRevisions).where(eq(postRevisions.id, revisionId)).get();
    if (!r || r.entityType !== "page") throw new UserError("找不到版本");
    const p = await db.select().from(pages).where(eq(pages.id, r.entityId)).get();
    if (!p) throw new UserError("找不到頁面");
    await db.update(pages).set({ title: r.title, source: r.source, hast: r.hast, updatedAt: Date.now() }).where(eq(pages.id, p.id));
    const version = await writeRevision({ entityType: "page", entityId: p.id, title: r.title, source: r.source, hast: r.hast, kind: "restore", authorId: user.id, note: `還原自 v${r.version}` });
    if (p.status === "published") revalidateContent([`/${p.slug}`]);
    return { version, title: r.title, source: r.source };
  });
}
