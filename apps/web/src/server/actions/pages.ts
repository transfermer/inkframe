"use server";

import { and, eq, ne } from "drizzle-orm";
import { isValidSlug, slugify } from "@/lib/slug";
import { requirePermission } from "../auth/session";
import { checkSource, prepareHast, writeRevision } from "../content";
import { getDb } from "../db";
import { pages, postRevisions } from "../db/schema";
import { FEED_PATHS, revalidateContent } from "../revalidate";
import { audit } from "../audit";
import { syncPageSearch } from "../search";
import { trashPage } from "../trash";
import { loadBlocksData, validateBlocksSource } from "../blocks";
import { parseDoc } from "@/lib/blocks/types";
import { act, UserError } from "./_util";

export type PageInput = {
  id?: number;
  title: string;
  slug: string;
  type: "mdx" | "markdown" | "html" | "blocks";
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

const RESERVED = new Set(["admin", "posts", "page", "category", "tag", "feed", "m", "login", "setup", "auth", "api", "_next", "links", "works", "photos", "search", "subscribe", "me"]);

export async function savePage(input: PageInput) {
  return act(async () => {
    const user = await requirePermission("page.manage");
    const db = await getDb();
    if (input.type === "blocks") input = { ...input, source: validateBlocksSource(input.source), hast: null };
    else checkSource(input.source);
    const now = Date.now();
    const slug = slugify(input.slug || input.title);
    if (!slug || !isValidSlug(slug) || RESERVED.has(slug)) throw new UserError("網址不可用（保留字或格式錯誤）");
    const dup = await db
      .select({ id: pages.id })
      .from(pages)
      .where(input.id ? and(eq(pages.slug, slug), ne(pages.id, input.id)) : eq(pages.slug, slug))
      .get();
    if (dup) throw new UserError("網址已被其他頁面使用");
    const hast = input.type === "blocks" ? null : prepareHast(input.hast);
    const existing = input.id ? await db.select().from(pages).where(eq(pages.id, input.id)).get() : undefined;
    if (input.id && !existing) throw new UserError("找不到頁面");
    if (existing?.deletedAt) throw new UserError("此頁面在回收桶中，請先還原");
    if (existing && (existing.type === "blocks") !== (input.type === "blocks")) throw new UserError("區塊頁面與一般頁面不能互相轉換");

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
    if (existing?.status === "published" || status === "published") {
      revalidateContent([`/${slug}`, existing ? `/${existing.slug}` : "", ...FEED_PATHS].filter(Boolean));
      await syncPageSearch(id);
    }
    if (input.intent !== "autosave") {
      const verb = !existing ? "create" : input.intent === "publish" ? "publish" : input.intent === "unpublish" ? "unpublish" : "update";
      const pick = (r: Record<string, unknown> | undefined) => r && { title: r.title, slug: r.slug, type: r.type, status: r.status, visibility: r.visibility, showInNav: r.showInNav, navOrder: r.navOrder, seoTitle: r.seoTitle, seoDescription: r.seoDescription, excerpt: r.excerpt, source: r.source };
      await audit({ action: `page.${verb}`, entityType: "page", entityId: id, label: values.title, summary: `v${version}`, before: pick(existing as Record<string, unknown> | undefined) ?? null, after: pick(values as unknown as Record<string, unknown>) });
    }
    return { id, slug, status, version, updatedAt: now };
  });
}

export async function deletePage(id: number) {
  return act(async () => {
    const user = await requirePermission("page.manage");
    const db = await getDb();
    const p = await db.select().from(pages).where(eq(pages.id, id)).get();
    if (!p) throw new UserError("找不到頁面");
    await trashPage(id, user);
    await audit({ action: "page.trash", entityType: "page", entityId: id, label: p.title, summary: `原狀態 ${p.status}` });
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
    if (p.deletedAt) throw new UserError("此頁面在回收桶中，請先還原");
    await db.update(pages).set({ title: r.title, source: r.source, hast: r.hast, updatedAt: Date.now() }).where(eq(pages.id, p.id));
    const version = await writeRevision({ entityType: "page", entityId: p.id, title: r.title, source: r.source, hast: r.hast, kind: "restore", authorId: user.id, note: `還原自 v${r.version}` });
    if (p.status === "published") {
      revalidateContent([`/${p.slug}`]);
      await syncPageSearch(p.id);
    }
    await audit({ action: "page.revision_restore", entityType: "page", entityId: p.id, label: r.title, summary: `還原自 v${r.version} → v${version}`, before: { title: p.title, source: p.source }, after: { title: r.title, source: r.source } });
    return { version, title: r.title, source: r.source };
  });
}

/** Page builder live preview: the rows dynamic blocks (posts / works / photos / links) would show. */
export async function previewBlocksData(source: string) {
  return act(async () => {
    await requirePermission("page.manage");
    if (source.length > 1_600_000) throw new UserError("頁面內容過大");
    return loadBlocksData(parseDoc(source));
  });
}

