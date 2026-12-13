"use server";

import tx from "@locale/server/actions/auth";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { and, eq, lt } from "drizzle-orm";
import { hasAnyUser } from "../auth/setup";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomToken, safeEqual, shortId } from "../auth/crypto";
import { createSession, destroyCurrentSession, requestMeta, requireUser } from "../auth/session";
import { getDb, getEnv } from "../db";
import { authChallenges, passkeys, users } from "../db/schema";
import { rateLimit } from "../rate-limit";
import { getSettings } from "../settings";
import { act, UserError } from "./_util";
import { audit } from "../audit";

const CHALLENGE_COOKIE = "if_chal";
const CHALLENGE_TTL = 5 * 60_000;

async function limitOrThrow(bucket: string, limit: number, windowSec: number) {
  const { ip } = await requestMeta();
  const r = await rateLimit(`${bucket}:${ip}`, limit, windowSec);
  if (!r.ok) throw new UserError(tx.tooManyAttemptsTry(Math.ceil(r.retryAfter / 60)));
}

async function rp() {
  const meta = await requestMeta();
  const url = new URL(meta.origin);
  const settings = await getSettings();
  return { rpID: url.hostname, origin: url.origin, rpName: settings.site.title || "INKFRAME" };
}

async function storeChallenge(challenge: string, kind: "register" | "login", userId: string | null) {
  const db = await getDb();
  const id = randomToken(16);
  const now = Date.now();
  await db.delete(authChallenges).where(lt(authChallenges.expiresAt, now));
  await db.insert(authChallenges).values({ id, challenge, kind, userId, expiresAt: now + CHALLENGE_TTL });
  const meta = await requestMeta();
  (await cookies()).set(CHALLENGE_COOKIE, id, { httpOnly: true, secure: meta.proto === "https", sameSite: "strict", path: "/", maxAge: CHALLENGE_TTL / 1000 });
}

async function takeChallenge(kind: "register" | "login") {
  const jar = await cookies();
  const id = jar.get(CHALLENGE_COOKIE)?.value;
  jar.delete(CHALLENGE_COOKIE);
  if (!id) throw new UserError(tx.verificationTimedOutPlease);
  const db = await getDb();
  const row = await db.select().from(authChallenges).where(eq(authChallenges.id, id)).get();
  await db.delete(authChallenges).where(eq(authChallenges.id, id));
  if (!row || row.kind !== kind || row.expiresAt < Date.now()) throw new UserError(tx.verificationTimedOutPlease);
  return row;
}

// ── First-run setup ──────────────────────────────────────────────────────────

/** Claim the first admin account with SETUP_TOKEN. Disabled once any user exists. */
export async function setupAdmin(_prev: unknown, form: FormData) {
  const res = await act(async () => {
    await limitOrThrow("setup", 5, 15 * 60);
    const env = await getEnv();
    if (!env.SETUP_TOKEN || env.SETUP_TOKEN.length < 12) throw new UserError(tx.setupTokenNotConfigured);
    if (await hasAnyUser()) throw new UserError(tx.setupHasAlreadyBeen);
    const token = String(form.get("token") ?? "");
    if (!safeEqual(token, env.SETUP_TOKEN)) throw new UserError(tx.incorrectSetupToken);
    const name = String(form.get("name") ?? "").trim().slice(0, 60) || "Admin";
    const githubLogin = String(form.get("github") ?? "").trim().replace(/^@/, "").toLowerCase() || null;
    if (githubLogin && !/^[a-z\d](?:[a-z\d-]{0,38})$/.test(githubLogin)) throw new UserError(tx.invalidGithubUsername);
    const db = await getDb();
    const id = `u_${shortId(12)}`;
    await db.insert(users).values({ id, name, githubLogin, role: "admin", status: "active", createdAt: Date.now() });
    await createSession(id, "setup");
    return id;
  });
  if (res.ok) redirect("/admin/account?welcome=1");
  return res;
}

// ── Passkeys ────────────────────────────────────────────────────────────────

export async function passkeyRegisterOptions() {
  return act(async () => {
    const user = await requireUser();
    const db = await getDb();
    const existing = await db.select({ id: passkeys.id, transports: passkeys.transports }).from(passkeys).where(eq(passkeys.userId, user.id)).all();
    const { rpID, rpName } = await rp();
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: user.githubLogin ?? user.name,
      userDisplayName: user.name,
      userID: new TextEncoder().encode(user.id),
      attestationType: "none",
      excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports ? JSON.parse(p.transports) : undefined })),
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
    });
    await storeChallenge(options.challenge, "register", user.id);
    return options;
  });
}

export async function passkeyRegisterVerify(response: RegistrationResponseJSON, name?: string) {
  return act(async () => {
    const user = await requireUser();
    const chal = await takeChallenge("register");
    if (chal.userId !== user.id) throw new UserError(tx.verificationFailed);
    const { rpID, origin } = await rp();
    const v = await verifyRegistrationResponse({ response, expectedChallenge: chal.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false });
    if (!v.verified) throw new UserError(tx.passkeyVerificationFailed);
    const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
    const db = await getDb();
    await db.insert(passkeys).values({
      id: credential.id,
      userId: user.id,
      publicKey: isoBase64URL.fromBuffer(credential.publicKey),
      counter: credential.counter,
      transports: JSON.stringify(credential.transports ?? []),
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      name: (name ?? "").slice(0, 60) || tx.passkey,
      createdAt: Date.now(),
    });
    await audit({ action: "passkey.add", entityType: "passkey", entityId: user.id, label: (name ?? "").slice(0, 60) || tx.passkey });
    return null;
  });
}

export async function passkeyLoginOptions() {
  return act(async () => {
    await limitOrThrow("pk-opt", 30, 10 * 60);
    const { rpID } = await rp();
    const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
    await storeChallenge(options.challenge, "login", null);
    return options;
  });
}

export async function passkeyLoginVerify(response: AuthenticationResponseJSON) {
  const res = await act(async () => {
    await limitOrThrow("pk-login", 10, 10 * 60);
    const chal = await takeChallenge("login");
    const db = await getDb();
    const pk = await db.select().from(passkeys).where(eq(passkeys.id, response.id)).get();
    if (!pk) throw new UserError(tx.passkeyNotFound);
    const { rpID, origin } = await rp();
    const v = await verifyAuthenticationResponse({
      response,
      expectedChallenge: chal.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: { id: pk.id, publicKey: isoBase64URL.toBuffer(pk.publicKey), counter: pk.counter, transports: pk.transports ? JSON.parse(pk.transports) : undefined },
      requireUserVerification: false,
    });
    if (!v.verified) throw new UserError(tx.verificationFailed);
    const u = await db.select().from(users).where(eq(users.id, pk.userId)).get();
    if (!u || u.status !== "active") throw new UserError(tx.accountDisabled2);
    await db.update(passkeys).set({ counter: v.authenticationInfo.newCounter, lastUsedAt: Date.now() }).where(eq(passkeys.id, pk.id));
    await createSession(u.id, "passkey");
    await audit({ action: "user.login", entityType: "session", entityId: u.id, label: u.name, summary: tx.passkeySign, actor: { id: u.id, name: u.name } });
    return null;
  });
  return res;
}

export async function deletePasskey(id: string) {
  return act(async () => {
    const user = await requireUser();
    const db = await getDb();
    const mine = await db.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.userId, user.id)).all();
    const me = await db.select({ githubId: users.githubId }).from(users).where(eq(users.id, user.id)).get();
    if (mine.length <= 1 && !me?.githubId) throw new UserError(tx.onlySignMethodLink);
    await db.delete(passkeys).where(and(eq(passkeys.id, id), eq(passkeys.userId, user.id)));
    await audit({ action: "passkey.remove", entityType: "passkey", entityId: user.id, label: id.slice(0, 16) });
    return null;
  });
}

export async function logout() {
  await destroyCurrentSession();
  redirect("/login");
}
