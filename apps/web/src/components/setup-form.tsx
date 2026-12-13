"use client";

import tx from "@locale/components/setup-form";
import { Button } from "@inkframe/ui";
import { useActionState } from "react";
import { setupAdmin } from "@/server/actions/auth";

export function SetupForm() {
  const [state, action, pending] = useActionState(setupAdmin, null);
  return (
    <form action={action} className="stack">
      {state && !state.ok ? <div className="err">{state.error}</div> : null}
      <div>
        <label className="lbl" htmlFor="token">SETUP_TOKEN</label>
        <input className="input" id="token" name="token" type="password" required autoComplete="off" />
      </div>
      <div>
        <label className="lbl" htmlFor="name">{tx.displayName}</label>
        <input className="input" id="name" name="name" required placeholder={tx.name} />
      </div>
      <div>
        <label className="lbl" htmlFor="github">{tx.githubUsernameOptionalLets}</label>
        <input className="input" id="github" name="github" placeholder="octocat" />
      </div>
      <Button primary type="submit" disabled={pending}>{pending ? tx.creating : tx.createAdminAccount}</Button>
    </form>
  );
}
