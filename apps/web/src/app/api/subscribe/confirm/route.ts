import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { subscribers } from "@/server/db/schema";
import { guard } from "@/server/security";
import { audit } from "@/server/audit";
import { maskEmail } from "@/lib/format";

export const dynamic = "force-dynamic";

/** POST (form from /subscribe/confirm?t=…) → confirmed. GET never changes state (mail scanners). */
export async function POST(req: Request) {
  const g = await guard("/api/subscribe/confirm");
  if (!g.ok) return new NextResponse("Forbidden", { status: 403 });
  const form = await req.formData().catch(() => null);
  const t = String(form?.get("t") ?? "");
  const url = new URL("/subscribe/confirm", req.url);
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(t)) {
    url.searchParams.set("r", "bad");
    return NextResponse.redirect(url, 303);
  }
  const db = await getDb();
  const s = await db.select().from(subscribers).where(eq(subscribers.token, t)).get();
  if (!s || s.status === "unsubscribed") url.searchParams.set("r", "bad");
  else {
    if (s.status === "pending") {
      await db.update(subscribers).set({ status: "confirmed", confirmedAt: Date.now() }).where(and(eq(subscribers.id, s.id), eq(subscribers.status, "pending")));
      await audit({ system: true, action: "subscriber.confirm", entityType: "subscriber", entityId: s.id, label: maskEmail(s.email) });
    }
    url.searchParams.set("r", "ok");
  }
  return NextResponse.redirect(url, 303);
}
