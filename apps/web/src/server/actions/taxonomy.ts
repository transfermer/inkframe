"use server";

import tx from "@locale/server/actions/taxonomy";
import { eq } from "drizzle-orm";
import { slugify } from "@/lib/slug";
import { requirePermission } from "../auth/session";
import { getDb } from "../db";
import { categories, tags } from "../db/schema";
import { FEED_PATHS, revalidateContent } from "../revalidate";
import { audit } from "../audit";
import { trashCategory, trashTag } from "../trash";
import { act, UserError } from "./_util";

export async function saveCategory(input: { id?: number; name: string; slug?: string; parentId?: number | null; description?: string; sort?: number }) {
  return act(async () => {
    await requirePermission("taxonomy.manage");
    const db = await getDb();
    const name = input.name.trim().slice(0, 60);
    const slug = slugify(input.slug || name);
    if (!name || !slug) throw new UserError(tx.nameCantEmpty);
    if (input.id && input.parentId === input.id) throw new UserError(tx.categoryCantItsOwn);
    if (input.id && input.parentId) {
      // prevent cycles
      let cur: number | null = input.parentId;
      for (let i = 0; cur && i < 20; i++) {
        if (cur === input.id) throw new UserError(tx.categoryLevelsCantForm);
        const parentRow: { parentId: number | null } | undefined = await db.select({ parentId: categories.parentId }).from(categories).where(eq(categories.id, cur)).get();
        cur = parentRow?.parentId ?? null;
      }
    }
    const dup = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug)).get();
    if (dup && dup.id !== input.id) throw new UserError(tx.slugAlreadyExists);
    const values = { name, slug, parentId: input.parentId ?? null, description: input.description?.slice(0, 300) ?? null, sort: input.sort ?? 0 };
    const before = input.id ? await db.select().from(categories).where(eq(categories.id, input.id)).get() : null;
    let id = input.id;
    if (input.id) await db.update(categories).set(values).where(eq(categories.id, input.id));
    else id = (await db.insert(categories).values(values).returning({ id: categories.id }).get()).id;
    await audit({ action: input.id ? "category.update" : "category.create", entityType: "category", entityId: id, label: name, before: before ?? null, after: values });
    revalidateContent([`/category/${slug}`, ...FEED_PATHS]);
    return null;
  });
}

export async function deleteCategory(id: number) {
  return act(async () => {
    const me = await requirePermission("taxonomy.manage");
    const c = await trashCategory(id, me);
    if (!c) throw new UserError(tx.categoryNotFound);
    await audit({ action: "category.trash", entityType: "category", entityId: id, label: c.name });
    return null;
  });
}

export async function saveTag(input: { id?: number; name: string; slug?: string }) {
  return act(async () => {
    await requirePermission("taxonomy.manage");
    const db = await getDb();
    const name = input.name.trim().slice(0, 40);
    const slug = slugify(input.slug || name);
    if (!name || !slug) throw new UserError(tx.nameCantEmpty);
    const dup = await db.select({ id: tags.id }).from(tags).where(eq(tags.slug, slug)).get();
    if (dup && dup.id !== input.id) throw new UserError(tx.tagAlreadyExists);
    const before = input.id ? await db.select().from(tags).where(eq(tags.id, input.id)).get() : null;
    let id = input.id;
    if (input.id) await db.update(tags).set({ name, slug }).where(eq(tags.id, input.id));
    else id = (await db.insert(tags).values({ name, slug }).returning({ id: tags.id }).get()).id;
    await audit({ action: input.id ? "tag.update" : "tag.create", entityType: "tag", entityId: id, label: name, before: before ?? null, after: { name, slug } });
    revalidateContent([`/tag/${slug}`, ...FEED_PATHS]);
    return null;
  });
}

export async function deleteTag(id: number) {
  return act(async () => {
    const me = await requirePermission("taxonomy.manage");
    const tg = await trashTag(id, me);
    if (!tg) throw new UserError(tx.tagNotFound);
    await audit({ action: "tag.trash", entityType: "tag", entityId: id, label: tg.name });
    return null;
  });
}
