"use client";

import { Button, Dot } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { fmtDate } from "@/lib/format";
import { untrust } from "@/server/actions/comments";
import { addBan, addRule, clearEvents, removeBan, removeRule, runCleanup, saveSecuritySettings, toggleRule, type RuleInput } from "@/server/actions/security";
import type { AllSettings } from "@/server/settings";

type Ban = { id: number; kind: string; value: string; reason: string | null; expiresAt: number | null; createdAt: number };
type Rule = { id: number; field: string; op: string; value: string; action: string; enabled: boolean; note: string | null; hits: number };
type Ev = { id: number; at: number; kind: string; ip: string | null; country: string | null; path: string | null; ua: string | null; detail: string | null };
type Trust = { identity: string; label: string | null; createdAt: number };

const KIND: Record<string, string> = { ban: "封鎖名單", waf: "WAF 規則", rate: "頻率限制", pow: "驗證失敗", honeypot: "蜜罐", fast: "送出過快", keyword: "關鍵字", links: "連結過多" };
const FIELD: Record<string, string> = { ua: "User-Agent", path: "路徑", country: "國家", ip: "IP" };
const OP: Record<string, string> = { contains: "包含", equals: "等於", prefix: "開頭為", regex: "正規式" };
const EXP = [
  { v: "1", l: "1 小時" },
  { v: "24", l: "1 天" },
  { v: "168", l: "7 天" },
  { v: "720", l: "30 天" },
  { v: "", l: "永久" },
];

export function SecurityManager({ myIp, bans, rules, events, trust, settings, tz, stats }: {
  myIp: string; bans: Ban[]; rules: Rule[]; events: Ev[]; trust: Trust[];
  settings: { security: AllSettings["security"]; comments: AllSettings["comments"] }; tz: string; stats: { day: number; total: number };
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [sec, setSec] = useState(settings.security);
  const [cm, setCm] = useState(settings.comments);
  const [kw, setKw] = useState(settings.security.keywords.join("\n"));
  const [nowMs] = useState(() => Date.now());

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      setMsg(r.ok ? { tone: "ok", text: ok } : { tone: "err", text: r.error ?? "失敗" });
      router.refresh();
    });

  function onBan(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const value = String(f.get("value") ?? "");
    const hours = String(f.get("hours") ?? "");
    run(() => addBan({ value, reason: String(f.get("reason") ?? ""), hours: hours ? Number(hours) : null }), `已封鎖 ${value}`);
    ev.currentTarget.reset();
  }
  function onRule(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    run(() => addRule({ field: f.get("field") as RuleInput["field"], op: f.get("op") as RuleInput["op"], value: String(f.get("value") ?? ""), action: f.get("action") as RuleInput["action"], note: String(f.get("note") ?? "") }), "已新增規則");
    ev.currentTarget.reset();
  }
  const num = (k: keyof AllSettings["security"]) => ({
    type: "number" as const,
    value: String(sec[k]),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setSec({ ...sec, [k]: Number(e.target.value) }),
  });

  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div className="stats">
        <div className="stat"><div className="v">{bans.filter((b) => !b.expiresAt || b.expiresAt > nowMs).length}</div><div className="k">生效中封鎖</div></div>
        <div className="stat"><div className="v">{rules.filter((r) => r.enabled).length}</div><div className="k">啟用規則</div></div>
        <div className="stat"><div className="v">{stats.day}</div><div className="k">24 小時攔截</div></div>
        <div className="stat"><div className="v">{trust.length}</div><div className="k">信任的留言者</div></div>
      </div>

      <div className="sec-grid2">
        <section>
          <h2 style={{ marginTop: 0 }}>封鎖名單（IP / CIDR）</h2>
          <form className="form-row ban-form" onSubmit={onBan} style={{ marginBottom: 12 }}>
            <input className="input" name="value" placeholder="203.0.113.7 或 203.0.113.0/24" aria-label="IP 或 CIDR" required style={{ width: 230 }} />
            <input className="input" name="reason" placeholder="原因" aria-label="原因" style={{ width: 140 }} />
            <select className="select" name="hours" aria-label="期限" defaultValue="720">{EXP.map((e) => <option key={e.l} value={e.v}>{e.l}</option>)}</select>
            <Button small primary disabled={busy} type="submit">封鎖</Button>
          </form>
          <table className="tbl">
            <thead><tr><th>對象</th><th>原因</th><th>到期</th><th /></tr></thead>
            <tbody>
              {bans.map((b) => {
                const live = !b.expiresAt || b.expiresAt > nowMs;
                return (
                  <tr key={b.id} className={live ? undefined : "muted"}>
                    <td className="mono" style={{ textTransform: "none" }}><Dot tone={live ? "on" : "off"} />{b.value}{b.value === myIp ? "（你）" : ""}</td>
                    <td>{b.reason ?? "—"}</td>
                    <td className="mono">{b.expiresAt ? (live ? fmtDate(b.expiresAt, "full", tz) : "已過期") : "永久"}</td>
                    <td><button className="lnk" disabled={busy} onClick={() => run(() => removeBan(b.id), `已解除 ${b.value}`)}>解除</button></td>
                  </tr>
                );
              })}
              {!bans.length ? <tr><td colSpan={4} className="muted">沒有封鎖</td></tr> : null}
            </tbody>
          </table>

          <h2>WAF 規則</h2>
          <form className="form-row rule-form" onSubmit={onRule} style={{ marginBottom: 12 }}>
            <select className="select" name="field" aria-label="欄位">{Object.entries(FIELD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select className="select" name="op" aria-label="比對">{Object.entries(OP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input className="input" name="value" placeholder="例：python-requests / TW / /wp-login" aria-label="比對值" required style={{ width: 200 }} />
            <select className="select" name="action" aria-label="動作"><option value="block">封鎖</option><option value="challenge">提高驗證難度</option></select>
            <input className="input" name="note" placeholder="備註" aria-label="備註" style={{ width: 110 }} />
            <Button small primary disabled={busy} type="submit">新增</Button>
          </form>
          <table className="tbl">
            <thead><tr><th>條件</th><th>動作</th><th>命中</th><th /></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td><span className="mono">{FIELD[r.field]} {OP[r.op]}</span> <code className="mono" style={{ textTransform: "none" }}>{r.value}</code>{r.note ? <div className="help" style={{ marginTop: 2 }}>{r.note}</div> : null}</td>
                  <td className="mono"><Dot tone={r.enabled ? (r.action === "block" ? "on" : "mid") : "off"} />{r.action === "block" ? "封鎖" : "提高難度"}{r.enabled ? "" : "（停用）"}</td>
                  <td className="mono">{r.hits}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="lnk" disabled={busy} onClick={() => run(() => toggleRule(r.id, !r.enabled), r.enabled ? "已停用" : "已啟用")}>{r.enabled ? "停用" : "啟用"}</button>{" "}
                    <button className="lnk" disabled={busy} onClick={() => run(() => removeRule(r.id), "已刪除規則")}>刪除</button>
                  </td>
                </tr>
              ))}
              {!rules.length ? <tr><td colSpan={4} className="muted">沒有規則。國家欄位取自 Cloudflare 的 CF-IPCountry。</td></tr> : null}
            </tbody>
          </table>
        </section>

        <section>
          <h2 style={{ marginTop: 0 }}>留言與反垃圾設定</h2>
          <div className="box" style={{ padding: 16 }}>
            <label className="fld"><span>全站留言</span><input type="checkbox" checked={cm.enabled} onChange={(e) => setCm({ ...cm, enabled: e.target.checked })} style={{ flex: "none" }} aria-label="全站留言" /><span className="muted" style={{ fontSize: 13 }}>{cm.enabled ? "開放" : "關閉"}</span></label>
            <label className="fld">
              <span>審核模式</span>
              <select value={cm.moderation} onChange={(e) => setCm({ ...cm, moderation: e.target.value as typeof cm.moderation })} aria-label="審核模式">
                <option value="all">全部審核（信任者除外）</option>
                <option value="known">曾通過審核者免審</option>
                <option value="none">不審核，僅過濾垃圾</option>
              </select>
            </label>
            <div className="kv">
              <label className="fld"><span>連結上限</span><input {...num("maxLinks")} aria-label="連結上限" /></label>
              <label className="fld"><span>最短填寫秒數</span><input {...num("minFillSec")} aria-label="最短填寫秒數" /></label>
              <label className="fld"><span>PoW 基本難度</span><input {...num("powBase")} aria-label="PoW 基本難度" /></label>
              <label className="fld"><span>PoW 最高難度</span><input {...num("powMax")} aria-label="PoW 最高難度" /></label>
              <label className="fld"><span>驗證有效（分）</span><input {...num("powTtlMin")} aria-label="驗證有效分鐘" /></label>
              <label className="fld"><span>計數視窗（秒）</span><input {...num("rateWindowSec")} aria-label="計數視窗秒數" /></label>
              <label className="fld"><span>留言／視窗</span><input {...num("commentLimit")} aria-label="留言頻率上限" /></label>
              <label className="fld"><span>按讚／視窗</span><input {...num("likeLimit")} aria-label="按讚頻率上限" /></label>
              <label className="fld"><span>驗證／視窗</span><input {...num("powLimit")} aria-label="驗證頻率上限" /></label>
              <label className="fld"><span>事件保留（天）</span><input {...num("eventRetentionDays")} aria-label="事件保留天數" /></label>
            </div>
            <label className="lbl">關鍵字黑名單（每行一個；/正規式/ 亦可）→ 命中者標為垃圾</label>
            <textarea className="textarea" value={kw} onChange={(e) => setKw(e.target.value)} aria-label="關鍵字黑名單" placeholder={"例：\n博彩\n/viagra|cialis/"} />
            <p className="help">PoW 難度以位元計：每 +1 位元，瀏覽器平均運算量加倍。可疑 UA、頻繁請求或命中「提高驗證難度」規則時自動加碼。</p>
            <div style={{ marginTop: 12 }}>
              <Button primary disabled={busy} onClick={() => run(() => saveSecuritySettings({ security: { ...sec, keywords: kw.split("\n") }, comments: cm }), "設定已儲存")}>儲存設定</Button>
            </div>
          </div>

          <h2>信任的留言者</h2>
          <table className="tbl">
            <thead><tr><th>名稱</th><th>識別</th><th /></tr></thead>
            <tbody>
              {trust.map((x) => (
                <tr key={x.identity}>
                  <td>{x.label ?? "—"}</td>
                  <td className="mono" style={{ textTransform: "none" }}>{x.identity.startsWith("u:") ? "帳號" : "Email"} · {x.identity.slice(2, 12)}</td>
                  <td><button className="lnk" disabled={busy} onClick={() => run(() => untrust(x.identity), "已取消信任")}>取消信任</button></td>
                </tr>
              ))}
              {!trust.length ? <tr><td colSpan={3} className="muted">在「評論」中對留言按「信任作者」即可加入。</td></tr> : null}
            </tbody>
          </table>
        </section>
      </div>

      <h2>最近攔截事件</h2>
      <div className="filters">
        <span className="mono muted">共 {stats.total} 筆 · 保留 {settings.security.eventRetentionDays} 天（排程每小時清理）</span>
        <Button small disabled={busy} onClick={() => run(() => runCleanup(), "已清理過期資料")}>立即清理</Button>
        <Button small ghost disabled={busy} onClick={() => confirm("清空全部事件？") && run(() => clearEvents(), "已清空事件")}>清空</Button>
      </div>
      <table className="tbl ev-tbl">
        <thead><tr><th>時間</th><th>類型</th><th>IP</th><th>路徑</th><th>細節</th><th /></tr></thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.id}>
              <td className="mono">{fmtDate(e.at, "full", tz)}</td>
              <td className="mono">{KIND[e.kind] ?? e.kind}</td>
              <td className="mono" style={{ textTransform: "none" }} title={e.ua ?? ""}>{e.ip ?? "—"}{e.country ? ` · ${e.country}` : ""}</td>
              <td className="mono" style={{ textTransform: "none" }}>{e.path ?? "—"}</td>
              <td style={{ fontSize: 13 }}>{e.detail ?? ""}</td>
              <td>{e.ip && e.ip !== myIp && !bans.some((b) => b.value === e.ip) ? <button className="lnk" disabled={busy} onClick={() => run(() => addBan({ value: e.ip!, reason: KIND[e.kind] ?? e.kind, hours: 720 }), `已封鎖 ${e.ip}`)}>封鎖</button> : null}</td>
            </tr>
          ))}
          {!events.length ? <tr><td colSpan={6} className="muted">沒有事件</td></tr> : null}
        </tbody>
      </table>
    </>
  );
}
