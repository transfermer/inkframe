import "server-only";
import { unstable_rethrow } from "next/navigation";
import { AuthError } from "../auth/session";
import { StorageConfigError } from "../storage";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

/** A message safe to show to the user. */
export class UserError extends Error {}

export async function act<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AuthError || e instanceof UserError || e instanceof StorageConfigError) return { ok: false, error: e.message };
    console.error("[action]", e);
    return { ok: false, error: e instanceof Error && e.message.startsWith("GitHub") ? e.message : "發生錯誤，請稍後再試" };
  }
}
