import { NextResponse, type NextRequest } from "next/server";
import { destroyCurrentSession } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// POST-only + same-origin check (forms from our own admin).
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return new NextResponse("Forbidden", { status: 403 });
  await destroyCurrentSession();
  return NextResponse.redirect(new URL("/login", req.url), { status: 303 });
}
