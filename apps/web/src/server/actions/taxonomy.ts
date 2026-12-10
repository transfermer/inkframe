"use server";

import { eq } from "drizzle-orm";
import { slugify } from "@/lib/slug";
import { requirePermission } from "../auth/session";
import { getDb } from "../db";
import { categories, posts, tags } from "../db/schema";
import { FEED_PATHS, revalidateContent } from "../revalidate";
import { act, UserError } from "./_util";

export async function saveCategory(input: { id?: number; name: string; slug?: string; parentId?: number | null; description?: string; sort?: number }) {
  return act(async () => {
    await requirePermission("taxonomy.manage");
    const db = await getDb();
    const name = input.name.trim().slice(0, 60);
    const slug = slugify(input.slug || name);
    if (!name || !slug) throw new UserError("名稱不可空白");
    if (input.id && input.parentId === input.id) throw new UserError("不能把分類設為自己的子分類");
    if (input.id && input.parentId) {
      // prevent cycles
      let cur: number | null = input.parentId;
      for (let i = 0; cur && i < 20; i++) {
        if (cur === input.id) throw new UserError("分類層級不可形成循環");
        const parentRow: { parentId: number | null } | undefined = await db.select({ parentId: categories.parentId }).from(categories).where(eq(categories.id, cur)).get();
        cur = parentRow?.parentId ?? null;
      }
    }
    const dup = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug)).get();
    if (dup && dup.id !== input.id) throw new UserError("網址代稱已存在");
    const values = { name, slug, parentId: input.parentId ?? null, description: input.description?.slice(0, 300) ?? null, sort: input.sort ?? 0 };
    if (input.id) await db.update(categories).set(values).where(eq(categories.id, input.id));
    else await db.insert(categories).values(values);
    revalidateContent([`/category/${slug}`, ...FEED_PATHS]);
    return null;
  });
}

export async function deleteCategory(id: number) {
  return act(async () => {
    await requirePermission("taxonomy.manage");
    const db = await getDb();
    await db.update(categories).set({ parentId: null }).where(eq(categories.parentId, id));
    await db.update(posts).set({ categoryId: null }).where(eq(posts.categoryId, id));
    await db.delete(categories).where(eq(categories.id, id));
    revalidateContent(FEED_PATHS);
    return null;
  });
}

export async function saveTag(input: { id?: number; name: string; slug?: string }) {
  return act(async () => {
    await requirePermission("taxonomy.manage");
    const db = await getDb();
    const name = input.name.trim().slice(0, 40);
    const slug = slugify(input.slug || name);
    if (!name || !slug) throw new UserError("名稱不可空白");
    const dup = await db.select({ id: tags.id }).from(tags).where(eq(tags.slug, slug)).get();
    if (dup && dup.id !== input.id) throw new UserError("標籤已存在");
    if (input.id) await db.update(tags).set({ name, slug }).where(eq(tags.id, input.id));
    else await db.insert(tags).values({ name, slug });
    revalidateContent([`/tag/${slug}`, ...FEED_PATHS]);
    return null;
  });
}

export async function deleteTag(id: number) {
  return act(async () => {
    await requirePermission("taxonomy.manage");
    const db = await getDb();
    await db.delete(tags).where(eq(tags.id, id));
    revalidateContent(FEED_PATHS);
    return null;
  });
}
