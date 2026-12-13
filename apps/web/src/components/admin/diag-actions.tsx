"use client";

import tx from "@locale/components/admin/diag-actions";
import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { clearErrorLog, purgeCache, type PurgeKind } from "@/server/actions/ops";

export function PurgeButtons({ canPurge }: { canPurge: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const run = (kind: PurgeKind, label: string) =>
    start(async () => {
      const r = await purgeCache(kind);
      setMsg(r.ok ? { tone: "ok", text: tx.clearedRegeneratedNextView(label) } : { tone: "err", text: r.error });
      router.refresh();
    });
  if (!canPurge) return <p className="muted">{tx.requiresRegeneratePurgeCache}</p>;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="dg-acts" data-testid="purge-buttons">
        <Button small disabled={busy} onClick={() => run("all", tx.allPages)}>{tx.purgeFullSiteCache}</Button>
        <Button small disabled={busy} onClick={() => run("feeds", tx.feedsHomePage)}>{tx.feedsHomePage}</Button>
        <Button small disabled={busy} onClick={() => run("search", tx.searchIndex)}>{tx.searchIndex}</Button>
        <Button small disabled={busy} onClick={() => run("sections", tx.linksWorksAlbums)}>{tx.linksWorksAlbums}</Button>
      </div>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
    </div>
  );
}

export function ClearErrorsButton() {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <Button small ghost disabled={busy} onClick={() => confirm(tx.clearAllErrorRecords) && start(async () => { await clearErrorLog(); router.refresh(); })}>
      {tx.clearLog}
    </Button>
  );
}
