/**
 * Browser-side image pipeline: EXIF (no GPS) → resize to ≤3 widths → WebP.
 * The server never decodes or encodes images (Workers CPU budget).
 */
import tx from "@locale/lib/client/image";
export type ProcessedImage = {
  variants: { blob: Blob; width: number }[];
  width: number;
  height: number;
  mime: string;
  exif: Record<string, unknown> | null;
};

const TARGETS = [640, 1280, 1920];

async function encode(bitmap: ImageBitmap, w: number, h: number): Promise<Blob> {
  const draw = (ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D) => {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, w, h);
  };
  if (typeof OffscreenCanvas !== "undefined") {
    const c = new OffscreenCanvas(w, h);
    draw(c.getContext("2d")!);
    let b = await c.convertToBlob({ type: "image/webp", quality: 0.82 });
    if (b.type !== "image/webp") b = await c.convertToBlob({ type: "image/jpeg", quality: 0.85 });
    return b;
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));
  let b = await toBlob("image/webp", 0.82);
  if (!b || b.type !== "image/webp") b = await toBlob("image/jpeg", 0.85);
  if (!b) throw new Error(tx.couldntEncodeImage);
  return b;
}

/** Exif subset for the photo wall. GPS is read only when 設定 → 相簿 → 保留 GPS is on
 *  (the server strips it again otherwise). The re-encoded WebP itself carries no metadata. */
export async function readExif(file: File, keepGps = false): Promise<Record<string, unknown> | null> {
  try {
    const exifr = (await import("exifr")).default;
    const data = await exifr.parse(file, {
      pick: ["Make", "Model", "LensModel", "FNumber", "ExposureTime", "ISO", "FocalLength", "FocalLengthIn35mmFormat", "DateTimeOriginal", "OffsetTimeOriginal", ...(keepGps ? ["GPSLatitude", "GPSLongitude", "GPSLatitudeRef", "GPSLongitudeRef", "latitude", "longitude"] : [])],
      gps: keepGps,
      // keep DateTimeOriginal as the camera's wall-clock string (Exif has no time zone)
      reviveValues: false,
    });
    if (!data) return null;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (typeof v === "string" && /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}/.test(v)) out[k] = v.replace(/^(\d{4}):(\d{2}):(\d{2}) /, "$1-$2-$3T").slice(0, 19);
      else out[k] = v instanceof Date ? v.toISOString() : v;
    }
    return out;
  } catch {
    return null;
  }
}

export async function processImage(file: File, opts: { keepGps?: boolean } = {}): Promise<ProcessedImage> {
  if (!file.type.startsWith("image/")) throw new Error(tx.onlyImageFilesAccepted);
  const [bitmap, exif] = await Promise.all([createImageBitmap(file, { imageOrientation: "from-image" }), readExif(file, !!opts.keepGps)]);
  const widths = [...new Set(TARGETS.map((w) => Math.min(w, bitmap.width)))].sort((a, b) => a - b);
  const variants: ProcessedImage["variants"] = [];
  for (const w of widths) {
    const h = Math.max(1, Math.round((bitmap.height / bitmap.width) * w));
    variants.push({ blob: await encode(bitmap, w, h), width: w });
  }
  const out = { variants, width: bitmap.width, height: bitmap.height, mime: variants[0].blob.type, exif };
  bitmap.close();
  return out;
}

export function toUploadForm(file: File, img: ProcessedImage, alt = "") {
  const fd = new FormData();
  const ext = img.mime === "image/webp" ? "webp" : "jpg";
  fd.set("meta", JSON.stringify({ name: file.name, width: img.width, height: img.height, alt, exif: img.exif, widths: img.variants.map((v) => v.width), mime: img.mime }));
  for (const v of img.variants) fd.append("variant", new File([v.blob], `${v.width}.${ext}`, { type: img.mime }));
  return fd;
}
