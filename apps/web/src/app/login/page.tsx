import tx from "@locale/app/login/page";
import { Logo } from "@inkframe/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginPanel } from "@/components/login-panel";
import { getCurrentUser } from "@/server/auth/session";
import { hasAnyUser } from "@/server/auth/setup";
import { getEnv } from "@/server/db";
import { guard } from "@/server/security";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: tx.sign, robots: { index: false } };

const ERRORS: Record<string, string> = {
  not_invited: tx.githubAccountHasNot,
  disabled: tx.accountDisabled,
  oauth_state: tx.signTimedOutState,
  rate_limited: tx.tooManyAttemptsPlease,
  github_not_configured: tx.githubOauthNotConfigured,
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const g = await guard("/login");
  if (!g.ok) {
    return (
      <div className="auth"><div className="card"><Logo /><h1>{tx.cantSign}</h1><div className="err">{tx.connectionHasBeenBlocked}</div></div></div>
    );
  }
  if (await getCurrentUser()) redirect("/admin");
  if (!(await hasAnyUser())) redirect("/setup");
  const env = await getEnv();
  const { error } = await searchParams;
  return (
    <div className="auth">
      <div className="card">
        <Logo />
        <h1>{tx.signAdmin}</h1>
        <p className="help">{tx.inkframeUsesNoPasswords}</p>
        {error ? <div className="err">{ERRORS[error] ?? tx.signFailedPleaseTry}</div> : null}
        <LoginPanel github={!!env.GITHUB_CLIENT_ID} dev={process.env.NODE_ENV === "development" || env.INKFRAME_DEV_LOGIN === "1"} />
      </div>
    </div>
  );
}
