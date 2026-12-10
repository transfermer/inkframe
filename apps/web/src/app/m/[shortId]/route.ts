import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, getEnv, platform } from "@/server/db";
import { media } from "@/server/db/schema";
import { getSettingsMemo } from "@/server/settings";
import { getStorage } from "@/server/storage";

export const dynamic = "force-dynamic";

const IMMUTABLE = "public, max-age=31536000, immutable";

function hotlinkAllowed(req: NextRequest, allow: string[], allowEmpty: boolean, siteUrl: string) {
  const ref = req.headers.get("referer");
  if (!ref) return allowEmpty;
  let host: string;
  try {
    host = new URL(ref).host.toLowerCase();
  } catch {
    return false;
  }
  const own = (req.headers.get("host") ?? "").toLowerCase();
  if (host === own) return true;
  if (siteUrl) {
    try {
      if (new URL(siteUrl).host.toLowerCase() === host) return true;
    } catch {
      /* ignore */
    }
  }
  return allow.some((a) => (a.startsWith("*.") ? host.endsWith(a.slice(1)) : host === a));
}

/**
 * /m/:shortId?w=640|1280|1920 — media proxy with hotlink protection.
 * Hot path: settings memo (isolate) → Cache API hit → done. Miss: one D1 read + one origin fetch.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ shortId: string }> }) {
  const { shortId } = await ctx.params;
  if (!/^[a-z0-9]{6,16}$/.test(shortId)) return new NextResponse("Not found", { status: 404 });
  const settings = await getSettingsMemo(300_000);
  if (!hotlinkAllowed(req, settings.media.hotlinkAllow, settings.media.allowEmptyReferer, settings.site.url)) {
    return new NextResponse("Hotlinking not allowed", { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const wanted = Number(req.nextUrl.searchParams.get("w") ?? 0) || 0;
  const cache = platform.getEdgeCache();
  const cacheKey = new Request(new URL(`/m/${shortId}?w=${wanted}`, req.url).toString());
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const db = await getDb();
  const m = await db.select().from(media).where(eq(media.shortId, shortId)).get();
  if (!m) return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
  const sizes = Object.values(JSON.parse(m.sizes ?? "{}") as Record<string, { key: string; w: number }>).sort((a, b) => a.w - b.w);
  const variant = (wanted ? sizes.find((s) => s.w >= wanted) : undefined) ?? sizes[sizes.length - 1] ?? { key: m.key, w: m.width ?? 0 };

  if (m.url && variant.key === m.key) {
    // Public origin (e.g. S3 public bucket): redirect, still behind the hotlink gate.
    return NextResponse.redirect(m.url, { status: 302 });
  }
  const storage = await getStorage(settings.storage, await getEnv(), m.driver as never);
  const obj = await storage.get(variant.key);
  if (!obj) return new NextResponse("Origin missing", { status: 502, headers: { "Cache-Control": "no-store" } });
  const res = new Response(obj.body as BodyInit, {
    headers: {
      "Content-Type": m.mime || obj.mime || "application/octet-stream",
      "Cache-Control": IMMUTABLE,
      ETag: `"${shortId}-${variant.w}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
  if (cache) {
    const [a, b] = res.body ? res.body.tee() : [null, null];
    platform.waitUntil(cache.put(cacheKey, new Response(b, res)));
    return new Response(a, res);
  }
  return res;
}
