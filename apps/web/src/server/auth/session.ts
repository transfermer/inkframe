import tx from "@locale/server/auth/session";
import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { can, atLeast, isStaff, type Permission, type Role } from "@/lib/rbac";
import { getDb } from "../db";
import { sessions, users, type User } from "../db/schema";
import { randomToken, sha256Hex } from "./crypto";

export const SESSION_COOKIE = "if_session";
/** Non-secret hint cookie ("1") so static pages only call /api/me when someone is signed in. */
export const HINT_COOKIE = "if_g";
const TTL_MS = 30 * 24 * 3600 * 1000;
const TOUCH_MS = 15 * 60 * 1000;

export type SessionUser = Pick<User, "id" | "name" | "role" | "githubLogin" | "avatarUrl" | "email"> & { sessionId: string };

export async function requestMeta() {
  const h = await headers();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "0.0.0.0";
  const ua = (h.get("user-agent") ?? "").slice(0, 200);
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const origin = h.get("origin") ?? `${proto}://${host}`;
  return { ip, ua, host, proto, origin };
}

export async function createSession(userId: string, method: string) {
  const db = await getDb();
  const meta = await requestMeta();
  const token = randomToken(32);
  const id = await sha256Hex(token);
  const now = Date.now();
  await db.insert(sessions).values({ id, userId, createdAt: now, lastSeenAt: now, expiresAt: now + TTL_MS, ip: meta.ip, userAgent: meta.ua, method });
  await db.update(users).set({ lastLoginAt: now }).where(eq(users.id, userId));
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: meta.proto === "https",
    sameSite: "lax",
    path: "/",
    maxAge: TTL_MS / 1000,
  });
  jar.set(HINT_COOKIE, "1", { httpOnly: false, secure: meta.proto === "https", sameSite: "lax", path: "/", maxAge: TTL_MS / 1000 });
  return id;
}

/** One D1 round-trip per admin request (join), touch at most every 15 min. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const id = await sha256Hex(token);
  const db = await getDb();
  const now = Date.now();
  const row = await db
    .select({
      sessionId: sessions.id, lastSeenAt: sessions.lastSeenAt,
      id: users.id, name: users.name, role: users.role, status: users.status,
      githubLogin: users.githubLogin, avatarUrl: users.avatarUrl, email: users.email,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, now)))
    .get();
  if (!row || row.status !== "active") return null;
  if (now - row.lastSeenAt > TOUCH_MS) {
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, id));
  }
  return { sessionId: row.sessionId, id: row.id, name: row.name, role: row.role as Role, githubLogin: row.githubLogin, avatarUrl: row.avatarUrl, email: row.email };
});

export async function destroyCurrentSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(sessions).where(eq(sessions.id, await sha256Hex(token)));
  }
  jar.delete(SESSION_COOKIE);
  jar.delete(HINT_COOKIE);
}

export class AuthError extends Error {
  constructor(public code: "UNAUTHENTICATED" | "FORBIDDEN", message?: string) {
    super(message ?? code);
  }
}

/** For admin pages: redirect to /login. Guests (registered commenters) go to /me. */
export async function requireUserPage(): Promise<SessionUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (!isStaff(u.role)) redirect("/me");
  return u;
}

/** For admin Server Actions: throw (caught by action wrapper). Guests are rejected. */
export async function requireUser(): Promise<SessionUser> {
  const u = await getCurrentUser();
  if (!u) throw new AuthError("UNAUTHENTICATED", tx.pleaseSignFirst);
  if (!isStaff(u.role)) throw new AuthError("FORBIDDEN", tx.guestAccountsCannotUse);
  return u;
}

/** Any signed-in account, including guests (notifications, own profile). */
export async function requireAnyUser(): Promise<SessionUser> {
  const u = await getCurrentUser();
  if (!u) throw new AuthError("UNAUTHENTICATED", tx.pleaseSignFirst);
  return u;
}

export async function requireRole(min: Role): Promise<SessionUser> {
  const u = await requireUser();
  if (!atLeast(u.role, min)) throw new AuthError("FORBIDDEN", tx.permissionDenied);
  return u;
}

export async function requirePermission(perm: Permission): Promise<SessionUser> {
  const u = await requireUser();
  if (!can(u.role, perm)) throw new AuthError("FORBIDDEN", tx.permissionDenied);
  return u;
}
