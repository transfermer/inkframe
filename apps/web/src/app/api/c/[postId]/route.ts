import { NextResponse } from "next/server";
import { buildPayload } from "@/server/comments";
import { getSettingsCached } from "@/server/cached";

/**
 * GET /api/c/:postId — approved comments + count for one post, as JSON.
 * ISR like the reader pages: generated on first request after a purge
 * (revalidatePath on approve / delete / like / new auto-approved comment),
 * then served from the incremental cache. No per-request DB query on a hit.
 */
export const dynamicParams = true;
export const dynamic = "force-static";
export async function generateStaticParams() {
  return [];
}

export async function GET(_req: Request, ctx: { params: Promise<{ postId: string }> }) {
  const id = Number((await ctx.params).postId);
  const empty = { postId: id, enabled: false, count: 0, github: false, generatedAt: Date.now(), comments: [], missing: true };
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json(empty);
  const payload = await buildPayload(id, await getSettingsCached());
  return NextResponse.json(payload ?? empty);
}
