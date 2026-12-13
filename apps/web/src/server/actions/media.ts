"use server";

import tx from "@locale/server/actions/media";
import { desc, eq } from "drizzle-orm";
import { can } from "@/lib/rbac";
import { shortId } from "../auth/crypto";
import { requirePermission, requireUser } from "../auth/session";
import { getDb, getEnv } from "../db";
import { media, type Media } from "../db/schema";
import { getSettings } from "../settings";
import { getStorage, resolveDriver } from "../storage";
import { audit } from "../audit";
import { trashMedia } from "../trash";
import { act, UserError } from "./_util";

const MAX_VARIANT_BYTES = 4 * 1024 * 1024;
/** Phase 4 security pass: the declared MIME must match the file's magic bytes (no HTML/SVG disguised as an image). */
function sniffImage(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70 && b[8] === 0x61 && b[9] === 0x76 && b[10] === 0x69) return "image/avif";
  return null;
}

const ALLOWED = new Set(["image/webp", "image/avif", "image/jpeg", "image/png", "image/gif", "image/svg+xml"]);

export type MediaMeta = {
  name: string;
  width: number;
  height: number;
  alt?: string;
  exif?: Record<string, unknown> | null;
  /** variant widths in the same order as the `variant` files */
  widths: number[];
  mime: string;
};

/**
 * Receives variants ALREADY resized + WebP-encoded in the browser.
 * The server only validates, stores and records — no image processing here.
 */
export async function uploadMedia(form: FormData) {
  return act(async () => {
    const user = await requirePermission("media.upload");
    const meta = JSON.parse(String(form.get("meta") ?? "{}")) as MediaMeta;
    const files = form.getAll("variant").filter((f): f is File => typeof f === "object" && "arrayBuffer" in f);
    if (!files.length || files.length > 4 || files.length !== meta.widths?.length) throw new UserError(tx.incompleteUploadData);
    const mime = files[0].type || meta.mime;
    if (!ALLOWED.has(mime)) throw new UserError(tx.unsupportedFileFormat);
    if (mime === "image/svg+xml") throw new UserError(tx.svgNotAcceptedSecurity);

    const [settings, env] = await Promise.all([getSettings(), getEnv()]);
    const driver = resolveDriver(settings.storage, env);
    const storage = await getStorage(settings.storage, env, driver);
    const sid = shortId(8);
    const d = new Date();
    const prefix = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const ext = mime === "image/webp" ? "webp" : mime.split("/")[1];
    const sizes: Record<string, { key: string; w: number; h: number; bytes: number }> = {};
    let largest = { key: "", bytes: 0, w: 0 };
    let url: string | undefined;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (f.size > MAX_VARIANT_BYTES) throw new UserError(tx.singleSizeExceeds4);
      const w = Math.round(meta.widths[i]);
      const h = Math.round((meta.height / meta.width) * w);
      const key = `${prefix}/${sid}-${w}.${ext}`;
      const data = new Uint8Array(await f.arrayBuffer());
      if (sniffImage(data) !== mime) throw new UserError(tx.fileContentDoesntMatch);
      const res = await storage.put(key, data, mime);
      sizes[String(w)] = { key, w, h, bytes: f.size };
      if (w > largest.w) {
        largest = { key, bytes: f.size, w };
        url = res.url;
      }
    }
    const db = await getDb();
    const row = await db
      .insert(media)
      .values({
        shortId: sid, key: largest.key, driver, url: url ?? null, mime, bytes: largest.bytes,
        width: Math.round(meta.width), height: Math.round(meta.height), sizes: JSON.stringify(sizes),
        exif: meta.exif ? JSON.stringify(cleanExif(meta.exif, settings.photos.keepGps)).slice(0, 4000) : null,
        alt: meta.alt?.slice(0, 300) ?? null, title: meta.name?.slice(0, 200) ?? null, uploaderId: user.id, createdAt: Date.now(),
      })
      .returning()
      .get();
    await audit({ action: "media.upload", entityType: "media", entityId: row.id, label: row.title ?? sid, summary: tx.sizes(files.length, driver) });
    return row as Media;
  });
}

export async function updateMediaAlt(id: number, alt: string) {
  return act(async () => {
    const user = await requirePermission("media.upload");
    const db = await getDb();
    const m = await db.select().from(media).where(eq(media.id, id)).get();
    if (!m) throw new UserError(tx.mediaNotFound);
    if (m.uploaderId !== user.id && !can(user.role, "media.manage.any")) throw new UserError(tx.permissionDenied);
    await db.update(media).set({ alt: alt.slice(0, 300) }).where(eq(media.id, id));
    await audit({ action: "media.update", entityType: "media", entityId: id, label: m.title ?? m.shortId, before: { alt: m.alt }, after: { alt: alt.slice(0, 300) } });
    return null;
  });
}

export async function deleteMedia(id: number) {
  return act(async () => {
    const user = await requirePermission("media.upload");
    const db = await getDb();
    const m = await db.select().from(media).where(eq(media.id, id)).get();
    if (!m) throw new UserError(tx.mediaNotFound);
    if (m.uploaderId !== user.id && !can(user.role, "media.manage.any")) throw new UserError(tx.permissionDenied);
    // Phase 3: → 回收桶. Stored variants stay until the bin item is purged.
    await trashMedia(id, user);
    await audit({ action: "media.trash", entityType: "media", entityId: id, label: m.title ?? m.shortId });
    return null;
  });
}

/** Exif subset allowed in the DB. GPS only when 設定 → 相簿 → 保留 GPS is on. */
const EXIF_KEYS = ["Make", "Model", "LensModel", "FNumber", "ExposureTime", "ISO", "FocalLength", "FocalLengthIn35mmFormat", "DateTimeOriginal", "OffsetTimeOriginal"];
function cleanExif(raw: Record<string, unknown>, keepGps: boolean) {
  const out: Record<string, unknown> = {};
  for (const k of EXIF_KEYS) {
    const v = raw[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "string") out[k] = v.slice(0, 80);
  }
  if (keepGps) {
    const lat = Number(raw.latitude);
    const lon = Number(raw.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      out.latitude = Math.round(lat * 1e5) / 1e5;
      out.longitude = Math.round(lon * 1e5) / 1e5;
    }
  }
  return out;
}

/** Used by the editor's image picker. */
export async function listMediaForPicker(limit = 60) {
  return act(async () => {
    await requireUser();
    const db = await getDb();
    return db
      .select({ id: media.id, shortId: media.shortId, alt: media.alt, title: media.title, width: media.width, height: media.height })
      .from(media)
      .orderBy(desc(media.id))
      .limit(limit)
      .all();
  });
}
