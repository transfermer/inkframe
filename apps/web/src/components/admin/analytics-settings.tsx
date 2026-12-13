"use client";

import tx from "@locale/components/admin/analytics-settings";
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
          setMsg(r.ok ? { tone: "ok", text: tx.analyticsSettingsSaved } : { tone: "err", text: r.error });
          router.refresh();
        });
      }}
    >
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> {tx.enableAnalyticsNoCookies}</label>
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.excludeSignedIn} onChange={(e) => setS({ ...s, excludeSignedIn: e.target.checked })} /> {tx.dontCountSignedViews}</label>
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={s.weeklyReport} onChange={(e) => setS({ ...s, weeklyReport: e.target.checked })} /> {tx.sendSiteAnalyticsReport}</label>
      <label className="fld v"><span>{tx.dataRetentionDays}</span><input type="number" name="retentionDays" min={7} max={3650} value={String(s.retentionDays)} onChange={(e) => setS({ ...s, retentionDays: Number(e.target.value) })} /></label>
      <p className="help" style={{ margin: 0 }}>{tx.dailyStatsOlderThan}</p>
      <div><Button small primary type="submit" disabled={busy}>{tx.saveSettings}</Button></div>
    </form>
  );
}
