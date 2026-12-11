"use server";

import { and, eq, ne } from "drizzle-orm";
import { ROLES, type Role } from "@/lib/rbac";
import { shortId } from "../auth/crypto";
import { requirePermission, requireUser } from "../auth/session";
import { getDb } from "../db";
import { sessions, users } from "../db/schema";
import { audit } from "../audit";
import { act, UserError } from "./_util";

export async function inviteUser(input: { githubLogin: string; role: Role; name?: string }) {
  return act(async () => {
    await requirePermission("users.manage");
    const login = input.githubLogin.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z\d](?:[a-z\d-]{0,38})$/.test(login)) throw new UserError("GitHub 使用者名稱格式不正確");
    if (!ROLES.includes(input.role)) throw new UserError("角色不正確");
    const db = await getDb();
    const dup = await db.select({ id: users.id }).from(users).where(eq(users.githubLogin, login)).get();
    if (dup) throw new UserError("此 GitHub 帳號已在名單中");
    const id = `u_${shortId(12)}`;
    await db.insert(users).values({ id, name: input.name?.trim() || login, githubLogin: login, role: input.role, status: "invited", createdAt: Date.now() });
    await audit({ action: "user.invite", entityType: "user", entityId: id, label: `@${login}`, after: { role: input.role, status: "invited" } });
    return null;
  });
}

async function assertNotLastAdmin(userId: string) {
  const db = await getDb();
  const others = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active"), ne(users.id, userId)))
    .get();
  if (!others) throw new UserError("至少需要保留一位啟用中的管理員");
}

export async function setUserRole(userId: string, role: Role) {
  return act(async () => {
    await requirePermission("users.manage");
    if (!ROLES.includes(role)) throw new UserError("角色不正確");
    const db = await getDb();
    const u = await db.select().from(users).where(eq(users.id, userId)).get();
    if (!u) throw new UserError("找不到使用者");
    if (u.role === "admin" && role !== "admin") await assertNotLastAdmin(userId);
    await db.update(users).set({ role }).where(eq(users.id, userId));
    await audit({ action: "user.role", entityType: "user", entityId: userId, label: u.name, before: { role: u.role }, after: { role } });
    return null;
  });
}

export async function setUserStatus(userId: string, status: "active" | "disabled") {
  return act(async () => {
    const me = await requirePermission("users.manage");
    if (me.id === userId && status === "disabled") throw new UserError("不能停用自己");
    const db = await getDb();
    const u = await db.select().from(users).where(eq(users.id, userId)).get();
    if (!u) throw new UserError("找不到使用者");
    if (u.role === "admin" && status === "disabled") await assertNotLastAdmin(userId);
    await db.update(users).set({ status }).where(eq(users.id, userId));
    if (status === "disabled") await db.delete(sessions).where(eq(sessions.userId, userId));
    await audit({ action: "user.status", entityType: "user", entityId: userId, label: u.name, before: { status: u.status }, after: { status } });
    return null;
  });
}

export async function deleteInvite(userId: string) {
  return act(async () => {
    await requirePermission("users.manage");
    const db = await getDb();
    const u = await db.select().from(users).where(and(eq(users.id, userId), eq(users.status, "invited"))).get();
    await db.delete(users).where(and(eq(users.id, userId), eq(users.status, "invited")));
    if (u) await audit({ action: "user.delete", entityType: "user", entityId: userId, label: u.githubLogin ? `@${u.githubLogin}` : u.name, summary: "刪除邀請" });
    return null;
  });
}

export async function revokeSession(sessionId: string) {
  return act(async () => {
    const me = await requireUser();
    const db = await getDb();
    const s = await db.select().from(sessions).where(eq(sessions.id, sessionId)).get();
    if (!s) return null;
    if (s.userId !== me.id && me.role !== "admin") throw new UserError("權限不足");
    await db.delete(sessions).where(eq(sessions.id, sessionId));
    await audit({ action: "session.revoke", entityType: "session", entityId: s.userId, summary: `${s.method ?? ""} ${s.userAgent?.slice(0, 60) ?? ""}` });
    return null;
  });
}

export async function revokeUserSessions(userId: string) {
  return act(async () => {
    const me = await requireUser();
    if (me.id !== userId && me.role !== "admin") throw new UserError("權限不足");
    const db = await getDb();
    await db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, me.sessionId)));
    await audit({ action: "session.revoke", entityType: "session", entityId: userId, summary: "撤銷其他所有工作階段" });
    return null;
  });
}

export async function updateProfile(input: { name: string; email?: string }) {
  return act(async () => {
    const me = await requireUser();
    const db = await getDb();
    const next = { name: input.name.trim().slice(0, 60) || me.name, email: input.email?.trim().slice(0, 120) || null };
    await db.update(users).set(next).where(eq(users.id, me.id));
    await audit({ action: "user.update", entityType: "user", entityId: me.id, label: next.name, before: { name: me.name, email: me.email }, after: next });
    return null;
  });
}
