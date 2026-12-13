/**
 * Browser-side OG card (1200×630 JPEG) in the INKFRAME style: paper background,
 * hard 4px ink borders + offset shadow, heavy CJK title, mono meta line.
 * Uses the self-hosted fonts already loaded by the admin (Inter / Noto Sans TC /
 * JetBrains Mono via @fontsource) — document.fonts.load() pulls the exact
 * unicode-range subsets the title needs before drawing.
 * The server never renders images (Workers CPU budget).
 */

import tx from "@locale/lib/client/og";
const W = 1200;
const H = 630;
const INK = "#111111";
const BG = "#F2F1EC";
const PAPER = "#FFFFFF";
const ACCENT = "#E4002B";
const SANS = '"Inter Variable", "Inter", "Noto Sans TC", system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';

export type OgInput = { title: string; site: string; host?: string; meta?: string };

export const ogKey = (title: string, site: string) => `v1|${site}|${title}`;

function tokens(s: string) {
  // latin words stay together, CJK / punctuation break per character
  return s.match(/[A-Za-z0-9][A-Za-z0-9'’.\-_/:+#]*|\s+|./gu) ?? [];
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = [];
  let line = "";
  for (const tk of tokens(text)) {
    const next = line + tk;
    if (ctx.measureText(next).width <= maxW || !line) {
      line = next;
      continue;
    }
    lines.push(line.trimEnd());
    line = /^\s+$/.test(tk) ? "" : tk;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

async function ensureFonts(title: string, site: string, meta: string) {
  if (!("fonts" in document)) return;
  await Promise.allSettled([
    document.fonts.load(`900 64px ${SANS}`, title),
    document.fonts.load(`900 40px ${SANS}`, site),
    document.fonts.load(`700 22px ${MONO}`, meta),
    document.fonts.load(`400 22px ${MONO}`, meta),
  ]);
}

export async function renderOgCard(input: OgInput): Promise<Blob> {
  const title = input.title.trim() || tx.untitled;
  const site = (input.site || "INKFRAME").trim();
  const meta = (input.meta ?? "").toUpperCase();
  const host = (input.host ?? "").toUpperCase();
  await ensureFonts(title, site, meta + host);

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // header: site name in logo style (the trailing dot is the brand accent)
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = INK;
  ctx.font = `900 40px ${SANS}`;
  const siteW = ctx.measureText(site).width;
  ctx.fillText(site, 64, 92);
  ctx.fillStyle = ACCENT;
  ctx.fillText(".", 64 + siteW, 92);
  ctx.fillStyle = INK;
  ctx.font = `700 20px ${MONO}`;
  ctx.textAlign = "right";
  if (host) ctx.fillText(host, W - 64, 88);
  ctx.textAlign = "left";
  ctx.fillRect(0, 128, W, 4);

  // card with hard offset shadow
  const box = { x: 64, y: 172, w: W - 128 - 12, h: 340 };
  ctx.fillRect(box.x + 12, box.y + 12, box.w, box.h);
  ctx.fillStyle = PAPER;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.strokeRect(box.x + 2, box.y + 2, box.w - 4, box.h - 4);

  // title: largest size that fits in ≤ 4 lines
  const maxW = box.w - 96;
  let size = 76;
  let lines: string[] = [];
  for (const s of [76, 68, 60, 52, 46]) {
    size = s;
    ctx.font = `900 ${s}px ${SANS}`;
    lines = wrap(ctx, title, maxW);
    if (lines.length * s * 1.14 <= box.h - 80) break;
  }
  const lh = size * 1.14;
  const maxLines = Math.max(1, Math.floor((box.h - 80) / lh));
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(last + "…").width > maxW) last = [...last].slice(0, -1).join("");
    lines[maxLines - 1] = last + "…";
  }
  ctx.fillStyle = INK;
  ctx.font = `900 ${size}px ${SANS}`;
  const blockH = lines.length * lh;
  let y = box.y + (box.h - blockH) / 2 + size * 0.92;
  for (const l of lines) {
    ctx.fillText(l, box.x + 48, y);
    y += lh;
  }

  // footer meta
  ctx.font = `400 22px ${MONO}`;
  ctx.fillText(meta, 64, H - 52);

  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
  if (!blob) throw new Error(tx.couldntGenerateOgImage);
  return blob;
}

/** FormData for the existing uploadMedia Server Action (single 1200 px JPEG variant). */
export function ogUploadForm(blob: Blob, slug: string, title: string) {
  const fd = new FormData();
  fd.set("meta", JSON.stringify({ name: `og-${slug || "post"}.jpg`, width: W, height: H, alt: tx.ogImage(title), exif: null, widths: [W], mime: "image/jpeg" }));
  fd.append("variant", new File([blob], `${W}.jpg`, { type: "image/jpeg" }));
  return fd;
}
