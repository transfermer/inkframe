import tx from "@locale/server/content";
import "server-only";
import type { Root } from "hast";
import { and, desc, eq } from "drizzle-orm";
import { sanitizeHast } from "@/lib/mdx/compile";
import { getDb } from "./db";
import { postRevisions } from "./db/schema";
import { UserError } from "./actions/_util";

const MAX_HAST_BYTES = 1_500_000;
const MAX_SOURCE_BYTES = 500_000;

/** Re-sanitize client-compiled HAST before it is stored. Never trust the browser. */
export function prepareHast(json: string | null | undefined): string | null {
  if (!json) return null;
  if (json.length > MAX_HAST_BYTES) throw new UserError(tx.contentTooLarge);
  let tree: Root;
  try {
    tree = JSON.parse(json) as Root;
  } catch {
    throw new UserError(tx.invalidCompiledOutput);
  }
  if (!tree || tree.type !== "root") throw new UserError(tx.invalidCompiledOutput);
  return JSON.stringify(sanitizeHast(tree));
}

export function checkSource(source: string) {
  if (source.length > MAX_SOURCE_BYTES) throw new UserError(tx.contentTooLargeMax);
}

type RevInput = {
  entityType: "post" | "page";
  entityId: number;
  title: string;
  source: string;
  hast: string | null;
  kind: "manual" | "autosave" | "publish" | "restore";
  authorId: string;
  note?: string | null;
};

/** Every save creates a revision; consecutive autosaves by the same author within 30 min collapse into one. */
export async function writeRevision(r: RevInput) {
  const db = await getDb();
  const last = await db
    .select()
    .from(postRevisions)
    .where(and(eq(postRevisions.entityType, r.entityType), eq(postRevisions.entityId, r.entityId)))
    .orderBy(desc(postRevisions.version))
    .limit(1)
    .get();
  const now = Date.now();
  if (r.kind === "autosave" && last && last.kind === "autosave" && last.authorId === r.authorId && now - last.createdAt < 30 * 60_000) {
    await db.update(postRevisions).set({ title: r.title, source: r.source, hast: r.hast, createdAt: now }).where(eq(postRevisions.id, last.id));
    return last.version;
  }
  if (last && last.source === r.source && last.title === r.title && r.kind !== "publish" && r.kind !== "restore") {
    return last.version; // no content change
  }
  const version = (last?.version ?? 0) + 1;
  await db.insert(postRevisions).values({ ...r, version, createdAt: now });
  return version;
}

export async function listRevisionsFor(entityType: "post" | "page", entityId: number, limit = 30) {
  const db = await getDb();
  return db
    .select({ id: postRevisions.id, version: postRevisions.version, kind: postRevisions.kind, title: postRevisions.title, note: postRevisions.note, createdAt: postRevisions.createdAt })
    .from(postRevisions)
    .where(and(eq(postRevisions.entityType, entityType), eq(postRevisions.entityId, entityId)))
    .orderBy(desc(postRevisions.version))
    .limit(limit)
    .all();
}
