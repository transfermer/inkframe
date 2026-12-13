"use client";

import tx from "@locale/components/login-panel";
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
      setErr(e instanceof Error ? e.message : tx.signFailed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      {err ? <div className="err">{err}</div> : null}
      <Button primary onClick={passkey} disabled={busy}>{busy ? tx.waitingDeviceVerification : tx.signPasskey}</Button>
      {github ? <LinkButton href="/auth/github">{tx.signGithub2}</LinkButton> : null}
      {dev ? <LinkButton ghost href="/auth/dev">{tx.devModeSignLocalhost}</LinkButton> : null}
    </div>
  );
}
