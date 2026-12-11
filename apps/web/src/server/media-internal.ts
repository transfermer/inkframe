import "server-only";
import { eq } from "drizzle-orm";
import { getDb, getEnv } from "./db";
import { media } from "./db/schema";
import { getSettings } from "./settings";
import { getStorage } from "./storage";

/** Best-effort removal of a media row + its stored variants (used for replaced auto OG cards). */
export async function removeMediaByShortId(shortId: string) {
  const db = await getDb();
  const m = await db.select().from(media).where(eq(media.shortId, shortId)).get();
  if (!m) return;
  try {
    const [settings, env] = await Promise.all([getSettings(), getEnv()]);
    const storage = await getStorage(settings.storage, env, m.driver as never);
    const sizes = JSON.parse(m.sizes ?? "{}") as Record<string, { key: string }>;
    for (const v of Object.values(sizes)) await storage.delete(v.key);
  } catch (e) {
    console.error("[media] storage delete failed", e);
  }
  await db.delete(media).where(eq(media.id, m.id));
}
