import tx from "@locale/server/actions/_util";
import "server-only";
import { unstable_rethrow } from "next/navigation";
import { AuthError, getCurrentUser } from "../auth/session";
import { guard } from "../security";
import { StorageConfigError } from "../storage";
import { logError } from "../ops";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

/** A message safe to show to the user. */
export class UserError extends Error {}

/** Ban / WAF for Server Actions. Admins are never locked out (they must be able to unban). */
async function actionGuard() {
  const g = await guard();
  if (g.ok) return;
  const u = await getCurrentUser();
  if (u?.role === "admin") return;
  throw new UserError(tx.connectionHasBeenBlocked);
}

export async function act<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await actionGuard();
    return { ok: true, data: await fn() };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AuthError || e instanceof UserError || e instanceof StorageConfigError) return { ok: false, error: e.message };
    console.error("[action]", e);
    logError("action", e);
    return { ok: false, error: e instanceof Error && e.message.startsWith("GitHub") ? e.message : tx.somethingWentWrongPlease };
  }
}
