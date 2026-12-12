"use client";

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
      setMsg(r.ok ? { tone: "ok", text: `已清除：${label}（下一次瀏覽時重新生成）` } : { tone: "err", text: r.error });
      router.refresh();
    });
  if (!canPurge) return <p className="muted">需要「重新生成 / 清除快取」權限。</p>;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="dg-acts" data-testid="purge-buttons">
        <Button small disabled={busy} onClick={() => run("all", "全站頁面")}>清除全站快取</Button>
        <Button small disabled={busy} onClick={() => run("feeds", "Feeds 與首頁")}>Feeds 與首頁</Button>
        <Button small disabled={busy} onClick={() => run("search", "搜尋索引")}>搜尋索引</Button>
        <Button small disabled={busy} onClick={() => run("sections", "友鏈 / 作品 / 相簿")}>友鏈 / 作品 / 相簿</Button>
      </div>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
    </div>
  );
}

export function ClearErrorsButton() {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <Button small ghost disabled={busy} onClick={() => confirm("清除所有錯誤紀錄？") && start(async () => { await clearErrorLog(); router.refresh(); })}>
      清除紀錄
    </Button>
  );
}
