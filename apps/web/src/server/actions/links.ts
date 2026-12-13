"use server";

import tx from "@locale/server/actions/links";
import { eq } from "drizzle-orm";
import { requirePermission } from "../auth/session";
import { audit } from "../audit";
import { getDb, getEnv } from "../db";
import { friendLinks } from "../db/schema";
import { runLinkChecks } from "../links";
import { checkUrl, OutboundError } from "../outbound";
import { revalidateSection } from "../revalidate";
import { getSettings } from "../settings";
import { trashLink } from "../trash";
import { act, UserError } from "./_util";

export type LinkInput = { id?: number; name: string; url: string; avatar?: string; description?: string; groupName?: string; sort?: number; hidden?: boolean };

const httpUrl = (v: string | undefined, label: string, required = false) => {
  const s = (v ?? "").trim().slice(0, 500);
  if (!s) {
    if (required) throw new UserError(tx.pleaseEnter(label));
    return null;
  }
  if (s.startsWith("/")) return s; // own media (/m/…)
  if (!/^https?:\/\/[^\s]+$/i.test(s)) throw new UserError(tx.mustHttpSUrl(label));
  return s;
};

export async function saveLink(input: LinkInput) {
  return act(async () => {
    await requirePermission("links.manage");
    const db = await getDb();
    const name = input.name.trim().slice(0, 60);
    if (!name) throw new UserError(tx.pleaseEnterName);
    const url = httpUrl(input.url, tx.url, true)!;
    try {
      checkUrl(url, await getEnv());
    } catch (e) {
      if (e instanceof OutboundError) throw new UserError(e.message);
      throw e;
    }
    const values = {
      name, url, avatar: httpUrl(input.avatar, tx.avatar), description: input.description?.trim().slice(0, 200) || null,
      groupName: (input.groupName ?? "").trim().slice(0, 40), sort: Math.round(Number(input.sort) || 0), hidden: !!input.hidden, updatedAt: Date.now(),
    };
    let id = input.id;
    const before = id ? await db.select().from(friendLinks).where(eq(friendLinks.id, id)).get() : null;
    if (id && !before) throw new UserError(tx.linkNotFound);
    if (id) {
      // a new URL starts over (unknown, re-checked on the next tick)
      const reset = before && before.url !== url ? { status: "unknown" as const, failCount: 0, lastCheckedAt: null, lastError: null, lastCode: null, latencyMs: null } : {};
      await db.update(friendLinks).set({ ...values, ...reset }).where(eq(friendLinks.id, id));
    } else id = (await db.insert(friendLinks).values({ ...values, createdAt: Date.now() }).returning({ id: friendLinks.id }).get()).id;
    await revalidateSection("links");
    await audit({ action: input.id ? "link.update" : "link.create", entityType: "link", entityId: id, label: name, before: before ?? null, after: values });
    return { id };
  });
}

export async function reorderLinks(order: { id: number; sort: number; groupName?: string }[]) {
  return act(async () => {
    await requirePermission("links.manage");
    const db = await getDb();
    for (const o of order.slice(0, 500)) {
      await db.update(friendLinks).set({ sort: Math.round(o.sort), ...(o.groupName !== undefined ? { groupName: o.groupName.slice(0, 40) } : {}) }).where(eq(friendLinks.id, o.id));
    }
    await revalidateSection("links");
    await audit({ action: "link.update", entityType: "link", label: tx.reorder, summary: tx.rows(order.length) });
    return null;
  });
}

export async function deleteLink(id: number) {
  return act(async () => {
    const me = await requirePermission("links.manage");
    const l = await trashLink(id, me);
    if (!l) throw new UserError(tx.linkNotFound);
    await audit({ action: "link.trash", entityType: "link", entityId: id, label: l.name });
    return null;
  });
}

/** Check selected links now (same code path as the cron). */
export async function checkLinksNow(ids: number[]) {
  return act(async () => {
    await requirePermission("links.manage");
    const r = await runLinkChecks(await getSettings(), { ids });
    await audit({ action: "link.check", entityType: "link", entityId: ids.slice(0, 20).join(","), label: tx.manualCheck, summary: tx.checkedStatusChanges2(r.checked, r.changed) });
    return r;
  });
}
