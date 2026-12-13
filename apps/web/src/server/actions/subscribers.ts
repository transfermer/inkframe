"use server";

import tx from "@locale/server/actions/subscribers";
import { eq, inArray } from "drizzle-orm";
import { maskEmail } from "@/lib/format";
import { requirePermission } from "../auth/session";
import { audit } from "../audit";
import { getDb } from "../db";
import { mailCampaigns } from "../db/schema";
import { trashSubscriber } from "../trash";
import { act, UserError } from "./_util";

/** Delete → 回收桶 (restorable with the same token, so old unsubscribe links keep working). */
export async function deleteSubscribers(ids: number[]) {
  return act(async () => {
    const user = await requirePermission("subscribers.manage");
    const list = [...new Set(ids.map(Number).filter(Number.isInteger))].slice(0, 200);
    if (!list.length) throw new UserError(tx.noSubscribersSelected);
    let n = 0;
    for (const id of list) {
      const s = await trashSubscriber(id, user);
      if (!s) continue;
      n++;
      await audit({ action: "subscriber.trash", entityType: "subscriber", entityId: id, label: maskEmail(s.email), summary: tx.previousStatus(s.status) });
    }
    return { deleted: n };
  });
}

/** Stop an active campaign (remaining recipients are not mailed). */
export async function cancelCampaign(id: number) {
  return act(async () => {
    await requirePermission("subscribers.manage");
    const db = await getDb();
    const c = await db.select().from(mailCampaigns).where(eq(mailCampaigns.id, id)).get();
    if (!c) throw new UserError(tx.sendJobNotFound);
    if (c.status !== "active") throw new UserError(tx.jobHasAlreadyFinished);
    await db.update(mailCampaigns).set({ status: "cancelled", finishedAt: Date.now(), lastError: tx.stoppedManually }).where(inArray(mailCampaigns.id, [id]));
    await audit({ action: "subscriber.campaign_cancel", entityType: "subscriber", entityId: `campaign:${id}`, label: tx.sendJob(id), summary: tx.stoppedAfterEmailsSent(c.sent) });
    return null;
  });
}
