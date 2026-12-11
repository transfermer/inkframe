import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/server/auth/crypto";
import { createSession, getCurrentUser, requestMeta } from "@/server/auth/session";
import { getDb, getEnv } from "@/server/db";
import { users } from "@/server/db/schema";
import { rateLimit } from "@/server/rate-limit";
import { shortId } from "@/server/auth/crypto";
import { guard } from "@/server/security";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const stateParam = req.nextUrl.searchParams.get("state") ?? "";
  const nextCookie = req.cookies.get("if_next")?.value ?? "/";
  const guestNext = nextCookie.startsWith("/") && !nextCookie.startsWith("//") ? nextCookie : "/";
  const fail = (code: string) =>
    NextResponse.redirect(new URL(stateParam.startsWith("guest.") ? guestNext : `/login?error=${code}`, req.url));
  if (!(await guard("/auth/github/callback")).ok) return new NextResponse("Forbidden", { status: 403 });
  const { ip } = await requestMeta();
  if (!(await rateLimit(`gh:${ip}`, 20, 600)).ok) return fail("rate_limited");

  const env = await getEnv();
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state") ?? "";
  const cookieState = req.cookies.get("if_oauth")?.value ?? "";
  if (!code || !state || !cookieState || !safeEqual(state, cookieState)) return fail("oauth_state");
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return fail("github_not_configured");

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "inkframe-cms" },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: new URL("/auth/github/callback", req.url).toString() }),
  });
  const tok = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!tok.access_token) return fail("oauth_token");
  const ghRes = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${tok.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "inkframe-cms" },
  });
  if (!ghRes.ok) return fail("oauth_user");
  const gh = (await ghRes.json()) as { id: number; login: string; name?: string; avatar_url?: string; email?: string };
  const login = gh.login.toLowerCase();
  const db = await getDb();

  if (state.startsWith("link.")) {
    const me = await getCurrentUser();
    if (!me) return fail("not_signed_in");
    const taken = await db.select({ id: users.id }).from(users).where(eq(users.githubId, gh.id)).get();
    if (taken && taken.id !== me.id) return NextResponse.redirect(new URL("/admin/account?error=github_taken", req.url));
    await db.update(users).set({ githubId: gh.id, githubLogin: login, avatarUrl: gh.avatar_url ?? null }).where(eq(users.id, me.id));
    const res = NextResponse.redirect(new URL("/admin/account?linked=1", req.url));
    res.cookies.delete({ name: "if_oauth", path: "/auth/github" });
    return res;
  }

  let user = await db.select().from(users).where(eq(users.githubId, gh.id)).get();
  if (!user && state.startsWith("guest.")) {
    // Commenter registration: invited staff accounts still bind by login first.
    const invited = await db.select().from(users).where(eq(users.githubLogin, login)).get();
    if (invited && !invited.githubId) {
      await db.update(users).set({ githubId: gh.id, status: invited.status === "invited" ? "active" : invited.status, avatarUrl: gh.avatar_url ?? null }).where(eq(users.id, invited.id));
      user = { ...invited, status: invited.status === "invited" ? "active" : invited.status };
    } else if (!invited) {
      const id = `u_${shortId(12)}`;
      await db.insert(users).values({ id, name: (gh.name || gh.login).slice(0, 60), githubId: gh.id, githubLogin: login, avatarUrl: gh.avatar_url ?? null, role: "guest", status: "active", createdAt: Date.now() });
      user = await db.select().from(users).where(eq(users.id, id)).get();
    } else return fail("oauth_user");
  }
  if (!user) {
    // Invited by GitHub username (first sign-in binds the numeric id).
    user = await db.select().from(users).where(eq(users.githubLogin, login)).get();
    if (!user || user.githubId) return fail("not_invited");
    await db.update(users).set({ githubId: gh.id, status: user.status === "invited" ? "active" : user.status, name: user.name === login && gh.name ? gh.name : user.name, avatarUrl: gh.avatar_url ?? null }).where(eq(users.id, user.id));
    user = { ...user, status: user.status === "invited" ? "active" : user.status };
  }
  if (user.status !== "active") return fail("disabled");
  await createSession(user.id, "github");
  const res = NextResponse.redirect(new URL(state.startsWith("guest.") ? guestNext : "/admin", req.url));
  res.cookies.delete({ name: "if_oauth", path: "/auth/github" });
  res.cookies.delete({ name: "if_next", path: "/auth/github" });
  return res;
}
