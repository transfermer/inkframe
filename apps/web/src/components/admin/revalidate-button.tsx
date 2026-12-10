"use client";

import { Button } from "@inkframe/ui";
import { useState, useTransition } from "react";
import { revalidateAll } from "@/server/actions/settings";
import { t } from "@/i18n/zh-Hant";

export function RevalidateButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <span style={{ display: "inline-flex", gap: 12, alignItems: "center" }}>
      <Button
        small
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await revalidateAll();
            setMsg(r.ok ? "已標記全站重新生成" : r.error);
          })
        }
      >
        {t.admin.actions.revalidateAll}
      </Button>
      {msg ? <span className="mono muted">{msg}</span> : null}
    </span>
  );
}
