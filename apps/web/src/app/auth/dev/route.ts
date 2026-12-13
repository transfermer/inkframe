import tx from "@locale/app/auth/dev/route";
import { asc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { createSession } from "@/server/auth/session";
import { getDb, getEnv } from "@/server/db";
import { users } from "@/server/db/schema";
import { ROLES, type Role } from "@/lib/rbac";

export const dynamic = "force-dynamic";

/**
 * DEV-ONLY login shortcut for local testing. Requires INKFRAME_DEV_LOGIN=1 (or NODE_ENV=development)
 * AND a localhost Host header. Signs in as the first active admin, or with ?as=<role> as a test
 * account of that role (created on first use; used by the RBAC denial tests).
 */
export async function GET(req: NextRequest) {
  const env = await getEnv();
  const host = (req.headers.get("host") ?? "").split(":")[0];
  const local = host === "localhost" || host === "127.0.0.1";
  const enabled = process.env.NODE_ENV === "development" || env.INKFRAME_DEV_LOGIN === "1";
  if (!enabled || !local) return new NextResponse("Not found", { status: 404 });
  const db = await getDb();
  const as = req.nextUrl.searchParams.get("as");
  if (as) {
    if (!(ROLES as readonly string[]).includes(as)) return new NextResponse("bad role", { status: 400 });
    const id = `u_test_${as}`;
    await db.insert(users).values({ id, name: tx.test(as), role: as as Role, status: "active", createdAt: Date.now() }).onConflictDoUpdate({ target: users.id, set: { role: as as Role, status: "active" } });
    await createSession(id, "dev");
    return NextResponse.redirect(new URL(req.nextUrl.searchParams.get("next") || "/admin", req.url));
  }
  const admin = await db.select().from(users).where(eq(users.role, "admin")).orderBy(asc(users.createdAt)).get();
  if (!admin) return NextResponse.redirect(new URL("/setup", req.url));
  await createSession(admin.id, "dev");
  return NextResponse.redirect(new URL(req.nextUrl.searchParams.get("next") || "/admin", req.url));
}
