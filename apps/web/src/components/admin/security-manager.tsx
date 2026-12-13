"use client";

import tx from "@locale/components/admin/security-manager";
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

const KIND: Record<string, string> = { ban: tx.banList, waf: tx.wafRule, rate: tx.rateLimit, pow: tx.verificationFailed, honeypot: tx.honeypot, fast: tx.submittedTooFast, keyword: tx.keyword, links: tx.tooManyLinks };
const FIELD: Record<string, string> = { ua: "User-Agent", path: tx.path, country: tx.country, ip: "IP" };
const OP: Record<string, string> = { contains: tx.contains, equals: tx.equals, prefix: tx.starts, regex: tx.regex };
const EXP = [
  { v: "1", l: tx.n1Hour },
  { v: "24", l: tx.n1Day },
  { v: "168", l: tx.n7Days },
  { v: "720", l: tx.n30Days },
  { v: "", l: tx.permanent },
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
      setMsg(r.ok ? { tone: "ok", text: ok } : { tone: "err", text: r.error ?? tx.failed });
      router.refresh();
    });

  function onBan(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const value = String(f.get("value") ?? "");
    const hours = String(f.get("hours") ?? "");
    run(() => addBan({ value, reason: String(f.get("reason") ?? ""), hours: hours ? Number(hours) : null }), tx.banned(value));
    ev.currentTarget.reset();
  }
  function onRule(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    run(() => addRule({ field: f.get("field") as RuleInput["field"], op: f.get("op") as RuleInput["op"], value: String(f.get("value") ?? ""), action: f.get("action") as RuleInput["action"], note: String(f.get("note") ?? "") }), tx.ruleAdded);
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
        <div className="stat"><div className="v">{bans.filter((b) => !b.expiresAt || b.expiresAt > nowMs).length}</div><div className="k">{tx.activeBans}</div></div>
        <div className="stat"><div className="v">{rules.filter((r) => r.enabled).length}</div><div className="k">{tx.enabledRules}</div></div>
        <div className="stat"><div className="v">{stats.day}</div><div className="k">{tx.blocked24H}</div></div>
        <div className="stat"><div className="v">{trust.length}</div><div className="k">{tx.trustedCommenters}</div></div>
      </div>

      <div className="sec-grid2">
        <section>
          <h2 style={{ marginTop: 0 }}>{tx.banListIpCidr}</h2>
          <form className="form-row ban-form" onSubmit={onBan} style={{ marginBottom: 12 }}>
            <input className="input" name="value" placeholder={tx.n20301137} aria-label={tx.ipCidr} required style={{ width: 230 }} />
            <input className="input" name="reason" placeholder={tx.reason} aria-label={tx.reason} style={{ width: 140 }} />
            <select className="select" name="hours" aria-label={tx.duration} defaultValue="720">{EXP.map((e) => <option key={e.l} value={e.v}>{e.l}</option>)}</select>
            <Button small primary disabled={busy} type="submit">{tx.ban}</Button>
          </form>
          <table className="tbl">
            <thead><tr><th>{tx.target}</th><th>{tx.reason}</th><th>{tx.expires}</th><th /></tr></thead>
            <tbody>
              {bans.map((b) => {
                const live = !b.expiresAt || b.expiresAt > nowMs;
                return (
                  <tr key={b.id} className={live ? undefined : "muted"}>
                    <td className="mono" style={{ textTransform: "none" }}><Dot tone={live ? "on" : "off"} />{b.value}{b.value === myIp ? tx.you : ""}</td>
                    <td>{b.reason ?? "—"}</td>
                    <td className="mono">{b.expiresAt ? (live ? fmtDate(b.expiresAt, "full", tz) : tx.expired) : tx.permanent}</td>
                    <td><button className="lnk" disabled={busy} onClick={() => run(() => removeBan(b.id), tx.lifted(b.value))}>{tx.lift}</button></td>
                  </tr>
                );
              })}
              {!bans.length ? <tr><td colSpan={4} className="muted">{tx.noBans}</td></tr> : null}
            </tbody>
          </table>

          <h2>{tx.wafRule}</h2>
          <form className="form-row rule-form" onSubmit={onRule} style={{ marginBottom: 12 }}>
            <select className="select" name="field" aria-label={tx.field}>{Object.entries(FIELD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select className="select" name="op" aria-label={tx.match}>{Object.entries(OP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input className="input" name="value" placeholder={tx.eGPythonRequests} aria-label={tx.matchValue} required style={{ width: 200 }} />
            <select className="select" name="action" aria-label={tx.action}><option value="block">{tx.ban}</option><option value="challenge">{tx.raiseVerificationDifficulty}</option></select>
            <input className="input" name="note" placeholder={tx.note} aria-label={tx.note} style={{ width: 110 }} />
            <Button small primary disabled={busy} type="submit">{tx.add}</Button>
          </form>
          <table className="tbl">
            <thead><tr><th>{tx.condition}</th><th>{tx.action}</th><th>{tx.hits}</th><th /></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td><span className="mono">{FIELD[r.field]} {OP[r.op]}</span> <code className="mono" style={{ textTransform: "none" }}>{r.value}</code>{r.note ? <div className="help" style={{ marginTop: 2 }}>{r.note}</div> : null}</td>
                  <td className="mono"><Dot tone={r.enabled ? (r.action === "block" ? "on" : "mid") : "off"} />{r.action === "block" ? tx.ban : tx.raiseDifficulty}{r.enabled ? "" : tx.disabled}</td>
                  <td className="mono">{r.hits}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="lnk" disabled={busy} onClick={() => run(() => toggleRule(r.id, !r.enabled), r.enabled ? tx.disabled2 : tx.enabled)}>{r.enabled ? tx.disable : tx.enable}</button>{" "}
                    <button className="lnk" disabled={busy} onClick={() => run(() => removeRule(r.id), tx.ruleDeleted)}>{tx.delete}</button>
                  </td>
                </tr>
              ))}
              {!rules.length ? <tr><td colSpan={4} className="muted">{tx.noRulesCountryField}</td></tr> : null}
            </tbody>
          </table>
        </section>

        <section>
          <h2 style={{ marginTop: 0 }}>{tx.commentAntiSpamSettings}</h2>
          <div className="box" style={{ padding: 16 }}>
            <label className="fld"><span>{tx.siteWideComments}</span><input type="checkbox" checked={cm.enabled} onChange={(e) => setCm({ ...cm, enabled: e.target.checked })} style={{ flex: "none" }} aria-label={tx.siteWideComments} /><span className="muted" style={{ fontSize: 13 }}>{cm.enabled ? tx.open : tx.closed}</span></label>
            <label className="fld">
              <span>{tx.moderationMode}</span>
              <select value={cm.moderation} onChange={(e) => setCm({ ...cm, moderation: e.target.value as typeof cm.moderation })} aria-label={tx.moderationMode}>
                <option value="all">{tx.moderateAllExceptTrusted}</option>
                <option value="known">{tx.skipAuthorsApprovedBefore}</option>
                <option value="none">{tx.noModerationFilterSpam}</option>
              </select>
            </label>
            <div className="kv">
              <label className="fld"><span>{tx.linkLimit}</span><input {...num("maxLinks")} aria-label={tx.linkLimit} /></label>
              <label className="fld"><span>{tx.minimumFillTimeSeconds}</span><input {...num("minFillSec")} aria-label={tx.minimumFillTimeSeconds} /></label>
              <label className="fld"><span>{tx.powBaseDifficulty}</span><input {...num("powBase")} aria-label={tx.powBaseDifficulty} /></label>
              <label className="fld"><span>{tx.powMaxDifficulty}</span><input {...num("powMax")} aria-label={tx.powMaxDifficulty} /></label>
              <label className="fld"><span>{tx.challengeValidMin}</span><input {...num("powTtlMin")} aria-label={tx.challengeValidityMinutes} /></label>
              <label className="fld"><span>{tx.countWindowSeconds}</span><input {...num("rateWindowSec")} aria-label={tx.countWindowSeconds2} /></label>
              <label className="fld"><span>{tx.commentsWindow}</span><input {...num("commentLimit")} aria-label={tx.commentRateLimit} /></label>
              <label className="fld"><span>{tx.likesWindow}</span><input {...num("likeLimit")} aria-label={tx.likeRateLimit} /></label>
              <label className="fld"><span>{tx.verificationsWindow}</span><input {...num("powLimit")} aria-label={tx.verificationRateLimit} /></label>
              <label className="fld"><span>{tx.eventRetentionDays}</span><input {...num("eventRetentionDays")} aria-label={tx.eventRetentionDays2} /></label>
            </div>
            <label className="lbl">{tx.keywordBlocklistOnePer}</label>
            <textarea className="textarea" value={kw} onChange={(e) => setKw(e.target.value)} aria-label={tx.keywordBlocklist} placeholder={tx.eGCasinoViagra} />
            <p className="help">{tx.powDifficultyBitsEach}</p>
            <div style={{ marginTop: 12 }}>
              <Button primary disabled={busy} onClick={() => run(() => saveSecuritySettings({ security: { ...sec, keywords: kw.split("\n") }, comments: cm }), tx.settingsSaved)}>{tx.saveSettings}</Button>
            </div>
          </div>

          <h2>{tx.trustedCommenters}</h2>
          <table className="tbl">
            <thead><tr><th>{tx.name}</th><th>{tx.identity}</th><th /></tr></thead>
            <tbody>
              {trust.map((x) => (
                <tr key={x.identity}>
                  <td>{x.label ?? "—"}</td>
                  <td className="mono" style={{ textTransform: "none" }}>{x.identity.startsWith("u:") ? tx.account : "Email"} · {x.identity.slice(2, 12)}</td>
                  <td><button className="lnk" disabled={busy} onClick={() => run(() => untrust(x.identity), tx.untrusted)}>{tx.untrust}</button></td>
                </tr>
              ))}
              {!trust.length ? <tr><td colSpan={3} className="muted">{tx.useTrustAuthorComment}</td></tr> : null}
            </tbody>
          </table>
        </section>
      </div>

      <h2>{tx.recentBlockedEvents}</h2>
      <div className="filters">
        <span className="mono muted">{tx.entriesKeptDaysCleaned(stats.total, settings.security.eventRetentionDays)}</span>
        <Button small disabled={busy} onClick={() => run(() => runCleanup(), tx.expiredDataCleanedUp)}>{tx.cleanUpNow}</Button>
        <Button small ghost disabled={busy} onClick={() => confirm(tx.clearAllEvents) && run(() => clearEvents(), tx.eventsCleared)}>{tx.clear}</Button>
      </div>
      <table className="tbl ev-tbl">
        <thead><tr><th>{tx.time}</th><th>{tx.type}</th><th>IP</th><th>{tx.path}</th><th>{tx.details}</th><th /></tr></thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.id}>
              <td className="mono">{fmtDate(e.at, "full", tz)}</td>
              <td className="mono">{KIND[e.kind] ?? e.kind}</td>
              <td className="mono" style={{ textTransform: "none" }} title={e.ua ?? ""}>{e.ip ?? "—"}{e.country ? ` · ${e.country}` : ""}</td>
              <td className="mono" style={{ textTransform: "none" }}>{e.path ?? "—"}</td>
              <td style={{ fontSize: 13 }}>{e.detail ?? ""}</td>
              <td>{e.ip && e.ip !== myIp && !bans.some((b) => b.value === e.ip) ? <button className="lnk" disabled={busy} onClick={() => run(() => addBan({ value: e.ip!, reason: KIND[e.kind] ?? e.kind, hours: 720 }), tx.banned(e.ip))}>{tx.ban}</button> : null}</td>
            </tr>
          ))}
          {!events.length ? <tr><td colSpan={6} className="muted">{tx.noEvents}</td></tr> : null}
        </tbody>
      </table>
    </>
  );
}
