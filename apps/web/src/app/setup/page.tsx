import tx from "@locale/app/setup/page";
import { Logo } from "@inkframe/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupForm } from "@/components/setup-form";
import { hasAnyUser } from "@/server/auth/setup";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: tx.setup, robots: { index: false } };

export default async function SetupPage() {
  if (await hasAnyUser()) redirect("/login");
  return (
    <div className="auth">
      <div className="card">
        <Logo />
        <h1>{tx.setUpInkframe}</h1>
        <p className="help">{tx.enterSetupTokenSet}</p>
        <SetupForm />
      </div>
    </div>
  );
}
