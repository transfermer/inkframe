"use client";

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
        <label className="lbl" htmlFor="name">顯示名稱</label>
        <input className="input" id="name" name="name" required placeholder="你的名字" />
      </div>
      <div>
        <label className="lbl" htmlFor="github">GitHub 使用者名稱（選填，之後可用 GitHub 登入）</label>
        <input className="input" id="github" name="github" placeholder="octocat" />
      </div>
      <Button primary type="submit" disabled={pending}>{pending ? "建立中⋯" : "建立管理員帳號 →"}</Button>
    </form>
  );
}
