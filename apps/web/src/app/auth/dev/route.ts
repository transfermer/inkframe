import { asc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { createSession } from "@/server/auth/session";
import { getDb, getEnv } from "@/server/db";
import { users } from "@/server/db/schema";

export const dynamic = "force-dynamic";

/**
 * DEV-ONLY login shortcut for local testing. Requires INKFRAME_DEV_LOGIN=1 (or NODE_ENV=development)
 * AND a localhost Host header. Signs in as the first active admin.
 */
export async function GET(req: NextRequest) {
  const env = await getEnv();
  const host = (req.headers.get("host") ?? "").split(":")[0];
  const local = host === "localhost" || host === "127.0.0.1";
  const enabled = process.env.NODE_ENV === "development" || env.INKFRAME_DEV_LOGIN === "1";
  if (!enabled || !local) return new NextResponse("Not found", { status: 404 });
  const db = await getDb();
  const admin = await db.select().from(users).where(eq(users.role, "admin")).orderBy(asc(users.createdAt)).get();
  if (!admin) return NextResponse.redirect(new URL("/setup", req.url));
  await createSession(admin.id, "dev");
  return NextResponse.redirect(new URL(req.nextUrl.searchParams.get("next") || "/admin", req.url));
}
