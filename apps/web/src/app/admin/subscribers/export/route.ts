import tx from "@locale/app/admin/subscribers/export/route";
import { asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { AuthError, requirePermission } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { getDb } from "@/server/db";
import { subscribers } from "@/server/db/schema";

export const dynamic = "force-dynamic";

const STATUS = new Set(["pending", "confirmed", "unsubscribed"]);
const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // CSV injection guard for spreadsheet apps
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : "");

/** GET /admin/subscribers/export?status=confirmed → UTF-8 CSV (with BOM for Excel). */
export async function GET(req: Request) {
  try {
    await requirePermission("subscribers.manage");
  } catch (e) {
    if (e instanceof AuthError) return new NextResponse("Forbidden", { status: 403 });
    throw e;
  }
  const st = new URL(req.url).searchParams.get("status") ?? "";
  const db = await getDb();
  const rows = await db.select().from(subscribers).where(STATUS.has(st) ? eq(subscribers.status, st as "confirmed") : undefined).orderBy(asc(subscribers.id)).limit(50_000).all();
  const head = ["id", "email", "status", "scope", "created_at", "confirmed_at", "unsubscribed_at", "last_sent_at", "sent_count"];
  const lines = [head.join(","), ...rows.map((r) => [r.id, r.email, r.status, r.scope, iso(r.createdAt), iso(r.confirmedAt), iso(r.unsubscribedAt), iso(r.lastSentAt), r.sentCount].map(cell).join(","))];
  await audit({ action: "subscriber.export", entityType: "subscriber", label: tx.exportCsv, summary: tx.rows(rows.length, STATUS.has(st) ? tx.text(st) : "") });
  return new NextResponse("\uFEFF" + lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="subscribers-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
