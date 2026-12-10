import { Logo } from "@inkframe/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupForm } from "@/components/setup-form";
import { hasAnyUser } from "@/server/auth/setup";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "初始化", robots: { index: false } };

export default async function SetupPage() {
  if (await hasAnyUser()) redirect("/login");
  return (
    <div className="auth">
      <div className="card">
        <Logo />
        <h1>初始化 INKFRAME</h1>
        <p className="help">輸入部署時設定的 SETUP_TOKEN 以建立第一位管理員。完成後此頁面會自動停用。</p>
        <SetupForm />
      </div>
    </div>
  );
}
