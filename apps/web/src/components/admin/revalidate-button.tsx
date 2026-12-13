"use client";

import tx from "@locale/components/admin/revalidate-button";
import { Button } from "@inkframe/ui";
import { useState, useTransition } from "react";
import { revalidateAll } from "@/server/actions/settings";
import t from "@locale/common";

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
            setMsg(r.ok ? tx.fullSiteRegenerationRequested : r.error);
          })
        }
      >
        {t.admin.actions.revalidateAll}
      </Button>
      {msg ? <span className="mono muted">{msg}</span> : null}
    </span>
  );
}
