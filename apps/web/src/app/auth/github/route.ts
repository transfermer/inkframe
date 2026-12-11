import { NextResponse, type NextRequest } from "next/server";
import { randomToken } from "@/server/auth/crypto";
import { getEnv } from "@/server/db";
import { guard } from "@/server/security";

export const dynamic = "force-dynamic";

/** Start GitHub OAuth. mode=login (default) | link (attach GitHub to the signed-in account). */
/** mode=guest: register / sign in as a commenter (role guest), then return to `next`. */
export async function GET(req: NextRequest) {
  if (!(await guard("/auth/github")).ok) return new NextResponse("Forbidden", { status: 403 });
  const env = await getEnv();
  const m = req.nextUrl.searchParams.get("mode");
  const mode = m === "link" ? "link" : m === "guest" ? "guest" : "login";
  const nextRaw = req.nextUrl.searchParams.get("next") ?? "/";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw.slice(0, 300) : "/";
  if (!env.GITHUB_CLIENT_ID) {
    // degrade gracefully: commenters go back to the post, staff to the login page
    return NextResponse.redirect(new URL(mode === "guest" ? next : "/login?error=github_not_configured", req.url));
  }
  const state = `${mode}.${randomToken(18)}`;
  const redirectUri = new URL("/auth/github/callback", req.url).toString();
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", "read:user");
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", mode === "guest" ? "true" : "false");
  const res = NextResponse.redirect(url);
  res.cookies.set("if_oauth", state, { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/auth/github", maxAge: 600 });
  if (mode === "guest") res.cookies.set("if_next", next, { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/auth/github", maxAge: 600 });
  return res;
}
