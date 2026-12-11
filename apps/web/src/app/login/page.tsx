import { Logo } from "@inkframe/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginPanel } from "@/components/login-panel";
import { getCurrentUser } from "@/server/auth/session";
import { hasAnyUser } from "@/server/auth/setup";
import { getEnv } from "@/server/db";
import { guard } from "@/server/security";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "登入", robots: { index: false } };

const ERRORS: Record<string, string> = {
  not_invited: "此 GitHub 帳號尚未受邀。請聯絡管理員。",
  disabled: "帳號已停用。",
  oauth_state: "登入逾時或狀態不符，請重試。",
  rate_limited: "嘗試次數過多，請稍後再試。",
  github_not_configured: "伺服器尚未設定 GitHub OAuth。",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const g = await guard("/login");
  if (!g.ok) {
    return (
      <div className="auth"><div className="card"><Logo /><h1>無法登入</h1><div className="err">你的連線已被封鎖。</div></div></div>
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
        <h1>登入後台</h1>
        <p className="help">INKFRAME 不使用密碼：以通行金鑰或 GitHub 帳號登入。</p>
        {error ? <div className="err">{ERRORS[error] ?? "登入失敗，請重試。"}</div> : null}
        <LoginPanel github={!!env.GITHUB_CLIENT_ID} dev={process.env.NODE_ENV === "development" || env.INKFRAME_DEV_LOGIN === "1"} />
      </div>
    </div>
  );
}
