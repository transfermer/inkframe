"use client";

import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveSettingsAction } from "@/server/actions/settings";
import type { AllSettings } from "@/server/settings";

export function AnalyticsSettingsForm({ initial }: { initial: AllSettings["analytics"] }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  return (
    <form
      className="box"
      style={{ padding: 16, display: "grid", gap: 8 }}
      data-testid="analytics-settings"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveSettingsAction("analytics", s);
          setMsg(r.ok ? { tone: "ok", text: "已儲存統計設定" } : { tone: "err", text: r.error });
          router.refresh();
        });
      }}
    >
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> 啟用統計（不使用 Cookie、不儲存 IP）</label>
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.excludeSignedIn} onChange={(e) => setS({ ...s, excludeSignedIn: e.target.checked })} /> 不計算已登入的瀏覽（站長與團隊）</label>
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.weeklyReport} onChange={(e) => setS({ ...s, weeklyReport: e.target.checked })} /> 每週一寄送站內統計報告</label>
      <label className="fld v"><span>資料保留天數</span><input type="number" name="retentionDays" min={7} max={3650} value={String(s.retentionDays)} onChange={(e) => setS({ ...s, retentionDays: Number(e.target.value) })} /></label>
      <p className="help" style={{ margin: 0 }}>超過保留天數的每日統計由排程刪除。訪客雜湊每天更換、隔天刪除，無法回推 IP。瀏覽器開啟「請勿追蹤 / GPC」時不計入。</p>
      <div><Button small primary type="submit" disabled={busy}>儲存設定</Button></div>
    </form>
  );
}
