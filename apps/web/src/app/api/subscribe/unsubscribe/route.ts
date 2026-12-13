import tx from "@locale/app/api/subscribe/unsubscribe/route";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { subscribers } from "@/server/db/schema";
import { audit } from "@/server/audit";
import { maskEmail } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * List-Unsubscribe target.
 *   POST "List-Unsubscribe=One-Click" (RFC 8058, sent by the mail provider) → 200.
 *   POST from the /subscribe/unsubscribe page form → 303 back to the page.
 *   GET → 303 to the confirmation page (GET never changes state).
 * The token in the URL is the credential; no Origin check (mail providers post cross-site).
 */
async function unsubscribe(t: string | null, oneClickNote: string) {
  if (!t || !/^[A-Za-z0-9_-]{20,64}$/.test(t)) return false;
  const db = await getDb();
  const s = await db.select({ id: subscribers.id, status: subscribers.status, email: subscribers.email }).from(subscribers).where(eq(subscribers.token, t)).get();
  if (!s) return false;
  if (s.status !== "unsubscribed") {
    await db.update(subscribers).set({ status: "unsubscribed", unsubscribedAt: Date.now() }).where(eq(subscribers.id, s.id));
    await audit({ system: true, action: "subscriber.unsubscribe", entityType: "subscriber", entityId: s.id, label: maskEmail(s.email), summary: oneClickNote });
  }
  return true;
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const page = new URL("/subscribe/unsubscribe", req.url);
  const t = u.searchParams.get("t");
  if (t) page.searchParams.set("t", t);
  return NextResponse.redirect(page, 303);
}

export async function POST(req: Request) {
  const u = new URL(req.url);
  const ct = req.headers.get("content-type") ?? "";
  let t = u.searchParams.get("t");
  let oneClick = false;
  if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    oneClick = form?.get("List-Unsubscribe") === "One-Click";
    t = t ?? (form?.get("t") ? String(form.get("t")) : null);
  }
  const done = await unsubscribe(t, oneClick ? tx.oneClickUnsubscribeMail : tx.unsubscribePage);
  if (oneClick) return new NextResponse(done ? "unsubscribed" : "unknown token", { status: done ? 200 : 404, headers: { "Cache-Control": "no-store" } });
  const page = new URL("/subscribe/unsubscribe", req.url);
  page.searchParams.set("r", done ? "ok" : "bad");
  return NextResponse.redirect(page, 303);
}
