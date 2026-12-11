import { NextResponse } from "next/server";
import { buildMeta, buildShard } from "@/server/search";

/**
 * GET /api/search/meta → { count, shards, … }; GET /api/search/:n → compact docs.
 * ISR JSON (OpenNext incremental cache in KV): regenerated once after a content change
 * (purgeSearchIndex), then served from cache. Querying happens entirely in the browser.
 */
export const dynamicParams = true;
export const dynamic = "force-static";
export async function generateStaticParams() {
  return [];
}

export async function GET(_req: Request, ctx: { params: Promise<{ shard: string }> }) {
  const shard = (await ctx.params).shard;
  if (shard === "meta") return NextResponse.json(await buildMeta());
  const n = Number(shard);
  if (!Number.isInteger(n) || n < 0 || n > 200) return NextResponse.json({ docs: [] });
  return NextResponse.json({ shard: n, docs: await buildShard(n) });
}
