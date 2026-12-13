"use client";

import tx from "@locale/components/subscribe/form";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { solvePow, type PowToken } from "@/lib/client/pow";

type Opt = { slug: string; name: string };

/** Email subscription (double opt-in). PoW starts solving as soon as the form is focused. */
export function SubscribeForm({ categories, tags }: { categories: Opt[]; tags: Opt[] }) {
  const [email, setEmail] = useState("");
  const [all, setAll] = useState(true);
  const [cats, setCats] = useState<string[]>([]);
  const [tgs, setTgs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const pow = useRef<{ promise: Promise<PowToken>; cancel: () => void } | null>(null);
  const hp = useRef<HTMLInputElement>(null);
  useEffect(() => () => pow.current?.cancel(), []);
  const warm = () => {
    if (!pow.current) pow.current = solvePow("subscribe");
  };
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      warm();
      const solved = await pow.current!.promise;
      pow.current = null;
      const r = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, website: hp.current?.value ?? "", scope: { all, categories: all ? [] : cats, tags: all ? [] : tgs }, pow: solved }),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      setMsg(r.ok ? { ok: true, text: j.message ?? tx.checkInboxClickConfirmation } : { ok: false, text: j.error ?? tx.subscriptionFailed });
      if (r.ok) setEmail("");
    } catch (err) {
      pow.current = null;
      setMsg({ ok: false, text: err instanceof Error ? err.message : tx.subscriptionFailed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sub-box" data-testid="subscribe">
      <b>{tx.getNewPostsEmail}</b>
      <form onSubmit={submit} onFocus={warm}>
        <input className="input" type="email" name="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        <input ref={hp} className="cm-hp" type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden />
        <button className="btn pri" type="submit" disabled={busy}>{busy ? tx.verifying : tx.subscribe2}</button>
      </form>
      {categories.length || tags.length ? (
        <div className="sub-scope">
          <label><input type="radio" name="scope" checked={all} onChange={() => setAll(true)} /> {tx.allPosts}</label>
          <label><input type="radio" name="scope" checked={!all} onChange={() => setAll(false)} /> {tx.onlyCertainCategoriesTags}</label>
        </div>
      ) : null}
      {!all ? (
        <div className="sub-scope">
          {categories.map((c) => <label key={`c-${c.slug}`}><input type="checkbox" checked={cats.includes(c.slug)} onChange={() => toggle(cats, setCats, c.slug)} /> {c.name}</label>)}
          {tags.map((t) => <label key={`t-${t.slug}`}><input type="checkbox" checked={tgs.includes(t.slug)} onChange={() => toggle(tgs, setTgs, t.slug)} /> #{t.name}</label>)}
        </div>
      ) : null}
      {msg ? <div className={msg.ok ? "ok" : "err"} role="status">{msg.text}</div> : null}
      <p className="help" style={{ margin: 0 }}>{tx.confirmationEmailSentFirst} <a href="/rss.xml">RSS</a> / <a href="/feed.json">JSON Feed</a> {tx.text3}</p>
    </div>
  );
}

const noop = () => () => {};

/** /subscribe/confirm and /subscribe/unsubscribe: the token stays in the browser until the button is pressed. */
export function TokenAction({ kind }: { kind: "confirm" | "unsubscribe" }) {
  const qs = useSyncExternalStore(noop, () => window.location.search, () => null);
  if (qs === null) return null;
  const state = new URLSearchParams(qs);
  const t = state.get("t") ?? "";
  const r = state.get("r");
  if (r === "ok") return <div className="ok" role="status">{kind === "confirm" ? tx.subscribedYoullGetEmail : tx.unsubscribedWontReceiveAny}</div>;
  if (r === "bad" || !t) return <div className="err" role="status">{tx.linkInvalidHasExpired}</div>;
  return (
    <form method="post" action={kind === "confirm" ? "/api/subscribe/confirm" : "/api/subscribe/unsubscribe"}>
      <input type="hidden" name="t" value={t} />
      <button className="btn pri" type="submit">{kind === "confirm" ? tx.confirmSubscription2 : tx.unsubscribe}</button>
    </form>
  );
}
