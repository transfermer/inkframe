"use server";

import { inArray } from "drizzle-orm";
import { requirePermission, requireUser } from "../auth/session";
import { audit } from "../audit";
import { getDb } from "../db";
import { trash } from "../db/schema";
import { can } from "@/lib/rbac";
import { purgeTrash, restoreTrash, TRASH_LABEL, TrashError, type TrashType } from "../trash";
import { act, UserError } from "./_util";

/** Who may restore / purge a bin item: the permission that could delete it. */
function permFor(type: string) {
  switch (type) {
    case "post":
      return "post.delete.any" as const;
    case "page":
      return "page.manage" as const;
    case "media":
      return "media.manage.any" as const;
    case "category":
    case "tag":
      return "taxonomy.manage" as const;
    case "comment":
      return "comments.moderate" as const;
    case "link":
      return "links.manage" as const;
    case "work":
      return "works.manage" as const;
    case "album":
      return "photos.manage" as const;
    case "subscriber":
      return "subscribers.manage" as const;
    default:
      return "settings.manage" as const;
  }
}

async function rows(ids: number[]) {
  const db = await getDb();
  return db.select().from(trash).where(inArray(trash.id, ids.slice(0, 100))).all();
}

export async function restoreTrashItems(ids: number[]) {
  return act(async () => {
    const user = await requireUser();
    const list = await rows(ids);
    let done = 0;
    const errors: string[] = [];
    for (const t of list) {
      if (!can(user.role, permFor(t.entityType)) && !(t.entityType === "post" && t.deletedBy === user.id && can(user.role, "post.delete.own"))) {
        errors.push(`${t.label}：權限不足`);
        continue;
      }
      try {
        await restoreTrash(t.id);
        done++;
        await audit({ action: `${t.entityType}.restore`, entityType: t.entityType, entityId: t.entityId, label: t.label, summary: "從回收桶還原" });
      } catch (e) {
        if (e instanceof TrashError) errors.push(`${t.label}：${e.message}`);
        else throw e;
      }
    }
    if (!done && errors.length) throw new UserError(errors.join("；"));
    return { restored: done, errors };
  });
}

export async function purgeTrashItems(ids: number[]) {
  return act(async () => {
    const user = await requireUser();
    const list = await rows(ids);
    let done = 0;
    for (const t of list) {
      if (!can(user.role, permFor(t.entityType))) continue;
      await purgeTrash(t.id);
      done++;
      await audit({ action: `${t.entityType}.purge`, entityType: t.entityType, entityId: t.entityId, label: t.label, summary: `永久刪除（${TRASH_LABEL[t.entityType as TrashType] ?? t.entityType}）` });
    }
    if (!done) throw new UserError("沒有可刪除的項目（權限不足？）");
    return { purged: done };
  });
}

export async function emptyTrash() {
  return act(async () => {
    await requirePermission("settings.manage");
    const db = await getDb();
    const all = await db.select({ id: trash.id }).from(trash).limit(200).all();
    for (const r of all) await purgeTrash(r.id);
    await audit({ action: "trash.purge", entityType: "trash", label: "清空回收桶", summary: `${all.length} 項` });
    return { purged: all.length };
  });
}
