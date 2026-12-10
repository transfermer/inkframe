"use client";

import { Button, LinkButton } from "@inkframe/ui";
import { useState } from "react";
import { passkeyLoginOptions, passkeyLoginVerify } from "@/server/actions/auth";

export function LoginPanel({ github, dev }: { github: boolean; dev: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function passkey() {
    setBusy(true);
    setErr(null);
    try {
      const o = await passkeyLoginOptions();
      if (!o.ok) throw new Error(o.error);
      const { startAuthentication } = await import("@simplewebauthn/browser");
      const resp = await startAuthentication({ optionsJSON: o.data });
      const v = await passkeyLoginVerify(resp);
      if (!v.ok) throw new Error(v.error);
      window.location.href = "/admin";
    } catch (e) {
      setErr(e instanceof Error ? e.message : "登入失敗");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      {err ? <div className="err">{err}</div> : null}
      <Button primary onClick={passkey} disabled={busy}>{busy ? "等待裝置驗證⋯" : "使用通行金鑰登入"}</Button>
      {github ? <LinkButton href="/auth/github">使用 GitHub 登入</LinkButton> : null}
      {dev ? <LinkButton ghost href="/auth/dev">開發模式登入（僅 localhost）</LinkButton> : null}
    </div>
  );
}
