import { NextResponse, type NextRequest } from "next/server";
import { randomToken } from "@/server/auth/crypto";
import { getEnv } from "@/server/db";

export const dynamic = "force-dynamic";

/** Start GitHub OAuth. mode=login (default) | link (attach GitHub to the signed-in account). */
export async function GET(req: NextRequest) {
  const env = await getEnv();
  if (!env.GITHUB_CLIENT_ID) return NextResponse.redirect(new URL("/login?error=github_not_configured", req.url));
  const mode = req.nextUrl.searchParams.get("mode") === "link" ? "link" : "login";
  const state = `${mode}.${randomToken(18)}`;
  const redirectUri = new URL("/auth/github/callback", req.url).toString();
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", "read:user");
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "false");
  const res = NextResponse.redirect(url);
  res.cookies.set("if_oauth", state, { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/auth/github", maxAge: 600 });
  return res;
}
