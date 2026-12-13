"use client";

import tx from "@locale/components/comments/island";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { renderCommentMarkdown } from "@/lib/comment-md";
import type { PowChallenge } from "@/lib/pow";
import type { CommentsPayload, PublicComment } from "@/server/comments";

/**
 * Comment section as a client island on an otherwise static post page.
 * Loads /api/c/:postId (ISR JSON) when scrolled near; the post HTML never changes.
 */

type Me = { name: string; avatar: string | null; staff: boolean; unread: number } | null;
type Solved = { token: string; nonce: string };

const fmt = (ms: number, tz: string) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(ms));
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")} ${g("hour") === "24" ? "00" : g("hour")}:${g("minute")}`;
};

export function Identicon({ seed, size = 36 }: { seed: string; size?: number }) {
  const cells: [number, number][] = [];
  // any seed alphabet (hex or base64url): FNV-1a → 15 bits, mirrored to a 5×5 grid
  let h = 0x811c9dc5;
  for (const ch of seed || "0") h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 3; x++) {
      const bit = ((h >>> (y * 3 + x)) & 1) === 1;
      if (bit) {
        cells.push([x, y]);
        if (x < 2) cells.push([4 - x, y]);
      }
    }
  return (
    <svg className="cm-av" width={size} height={size} viewBox="-1 -1 7 7" aria-hidden>
      <rect x="-1" y="-1" width="7" height="7" fill="#fff" />
      {cells.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#111" />)}
    </svg>
  );
}

/** Fetch a challenge and solve it in a Web Worker (SHA-256 via WebCrypto). */
function startPow(postId: number): { promise: Promise<Solved>; challenge: Promise<PowChallenge>; cancel: () => void } {
  let worker: Worker | null = null;
  const challenge = fetch("/api/pow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope: `post-${postId}` }) }).then(async (r) => {
    const j = (await r.json()) as PowChallenge & { error?: string };
    if (!r.ok) throw new Error(j.error || tx.couldntGetChallenge);
    return j;
  });
  const promise = challenge.then(
    (c) =>
      new Promise<Solved>((resolve, reject) => {
        worker = new Worker("/pow-worker.v1.js");
        worker.onmessage = (e: MessageEvent<{ nonce?: string }>) => {
          if (e.data.nonce) {
            resolve({ token: c.token, nonce: e.data.nonce });
            worker?.terminate();
          }
        };
        worker.onerror = () => reject(new Error(tx.verificationWorkerCouldntRun));
        worker.postMessage({ token: c.token, difficulty: c.difficulty });
      }),
  );
  promise.catch(() => {});
  return { promise, challenge, cancel: () => worker?.terminate() };
}

function CommentForm({ postId, parent, me, github, onDone, onCancel, onSignOut }: {
  postId: number;
  parent: PublicComment | null;
  me: Me;
  github: boolean;
  onDone: (status: "approved" | "pending") => void;
  onCancel?: () => void;
  onSignOut: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [body, setBody] = useState("");
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pow = useRef<ReturnType<typeof startPow> | null>(null);
  const issuedAt = useRef(0);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("if_guest") ?? "null") as { name?: string; email?: string } | null;
      if (saved) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setName(saved.name ?? "");
        setEmail(saved.email ?? "");
      }
    } catch {
      /* ignore */
    }
    return () => pow.current?.cancel();
  }, []);

  const warm = useCallback(() => {
    if (pow.current) return;
    pow.current = startPow(postId);
    issuedAt.current = Date.now();
    pow.current.challenge.catch((e: Error) => setErr(e.message));
  }, [postId]);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setErr(null);
    warm();
    try {
      setBusy(tx.verifying);
      const c = await pow.current!.challenge;
      if (c.expiresAt - Date.now() < 15_000) {
        pow.current = startPow(postId);
        await pow.current.challenge;
      }
      const sol = await pow.current!.promise;
      setBusy(tx.sending);
      const res = await fetch("/api/comment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId, parentId: parent?.id ?? null, name, email, body, website: hp, pow: sol }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; code?: string; status?: "approved" | "pending" };
      if (j.code !== "fast") pow.current = null; // challenge consumed (or invalid): get a fresh one next time
      if (!res.ok) {
        setErr(j.error || tx.sendFailed);
        return;
      }
      if (!me) localStorage.setItem("if_guest", JSON.stringify({ name, email }));
      setBody("");
      onDone(j.status ?? "pending");
    } catch (e) {
      pow.current = null;
      setErr(e instanceof Error ? e.message : tx.sendFailed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <form className="cm-form" onSubmit={submit} onFocus={warm}>
      {parent ? <div className="mono muted cm-replying">{tx.reply} {parent.name || tx.deletedComment}</div> : null}
      {me ? (
        <div className="cm-me">
          {me.avatar ? <img className="cm-av" src={me.avatar} alt="" width={28} height={28} /> : null}
          <span>{tx.commenting} <b>{me.name}</b> {tx.commentingAsSuffix}</span>
          <button type="button" className="lnk" onClick={onSignOut}>{tx.signOut}</button>
        </div>
      ) : (
        <div className="cm-ids">
          <input className="input" name="name" placeholder={tx.name} aria-label={tx.name} maxLength={40} required value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
          <input className="input" name="email" type="email" placeholder={tx.emailNotShown} aria-label={tx.email} maxLength={254} required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          {github ? <a className="btn sm" href={`/auth/github?mode=guest&next=${encodeURIComponent((typeof window === "undefined" ? "/" : window.location.pathname) + "#comments")}`}>{tx.signGithub}</a> : null}
        </div>
      )}
      <div className="cm-hp" aria-hidden>
        <label>
          {tx.website}
          <input name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
        </label>
      </div>
      <textarea className="textarea" name="body" placeholder={tx.shareThoughtsSupportsBold} aria-label={tx.comment} required maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
      {err ? <div className="err" role="alert">{err}</div> : null}
      <div className="cm-acts">
        <span className="mono muted">{busy ?? tx.markdownSubsetProofWork}</span>
        <span style={{ display: "flex", gap: 8 }}>
          {onCancel ? <button type="button" className="btn sm ghost" onClick={onCancel}>{tx.cancel}</button> : null}
          <button type="submit" className="btn sm pri" disabled={!!busy}>{parent ? tx.sendReply : tx.postComment}</button>
        </span>
      </div>
    </form>
  );
}

export function CommentsIsland({ postId, enabled: enabledStatic, tz }: { postId: number; enabled: boolean; tz: string }) {
  const [data, setData] = useState<CommentsPayload | null>(null);
  const [me, setMe] = useState<Me>(null);
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [liked, setLiked] = useState<Record<number, number>>({});
  const [loadErr, setLoadErr] = useState(false);
  const ref = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/c/${postId}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      setData((await r.json()) as CommentsPayload);
      setLoadErr(false);
    } catch {
      setLoadErr(true);
    }
  }, [postId]);

  useEffect(() => {
    const el = ref.current;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      void load();
      if (document.cookie.split("; ").includes("if_g=1")) {
        fetch("/api/me", { cache: "no-store" })
          .then((r) => r.json() as Promise<{ user: Me }>)
          .then((j) => setMe(j.user))
          .catch(() => {});
      }
    };
    if (!el || !("IntersectionObserver" in window) || location.hash.startsWith("#c")) {
      go();
      return;
    }
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && go(), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [load]);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLiked(JSON.parse(localStorage.getItem("if_likes") ?? "{}"));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (data && location.hash.startsWith("#c-")) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [data]);

  const tree = useMemo(() => {
    const by = new Map<number | null, PublicComment[]>();
    for (const c of data?.comments ?? []) {
      const k = c.parentId ?? null;
      by.set(k, [...(by.get(k) ?? []), c]);
    }
    return by;
  }, [data]);

  async function like(c: PublicComment) {
    if (liked[c.id]) return;
    const r = await fetch("/api/comment/like", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id }) });
    const j = (await r.json().catch(() => ({}))) as { likes?: number; error?: string };
    if (!r.ok) return setNotice(j.error ?? tx.likeFailed);
    const next = { ...liked, [c.id]: j.likes ?? c.likes + 1 };
    setLiked(next);
    localStorage.setItem("if_likes", JSON.stringify(next));
  }

  async function signOut() {
    await fetch("/api/me", { method: "DELETE" });
    setMe(null);
  }

  function done(status: "approved" | "pending") {
    setReplyTo(null);
    setNotice(status === "approved" ? tx.commentPublished : tx.commentSentWillAppear);
    if (status === "approved") void load();
  }

  const enabled = data ? data.enabled : enabledStatic;

  const renderList = (parent: number | null) =>
    (tree.get(parent) ?? []).map((c) => (
      <li key={c.id} id={`c-${c.id}`} className={`cm-item d${c.depth}`}>
        {c.deleted ? (
          <div className="cm-dead mono muted">{tx.commentWasDeleted}</div>
        ) : (
          <div className="cm-card">
            <div className="cm-h">
              {c.avatar ? <img className="cm-av" src={c.avatar} alt="" width={36} height={36} loading="lazy" /> : <Identicon seed={c.ident} />}
              <div>
                <b>{c.name}</b>
                {c.staff ? <span className="tag cm-staff">{tx.author}</span> : null}
                <div className="mono muted">{fmt(c.createdAt, tz)}</div>
              </div>
            </div>
            <div className="cm-body" dangerouslySetInnerHTML={{ __html: renderCommentMarkdown(c.body) }} />
            <div className="cm-f">
              <button type="button" className={`cm-like${liked[c.id] ? " on" : ""}`} onClick={() => like(c)} aria-pressed={!!liked[c.id]}>
                ▲ {liked[c.id] ? Math.max(liked[c.id], c.likes) : c.likes}
              </button>
              {enabled ? <button type="button" className="lnk" onClick={() => setReplyTo(replyTo === c.id ? null : c.id)}>{tx.reply}</button> : null}
            </div>
          </div>
        )}
        {replyTo === c.id && enabled ? (
          <CommentForm postId={postId} parent={c} me={me} github={!!data?.github} onDone={done} onCancel={() => setReplyTo(null)} onSignOut={signOut} />
        ) : null}
        {tree.get(c.id)?.length ? <ol className="cm-list">{renderList(c.id)}</ol> : null}
      </li>
    ));

  return (
    <section className="cm g12" id="comments" ref={ref} aria-label={tx.comments}>
      <div className="cm-side">
        <h2>{tx.comments}</h2>
        <div className="mono muted">{data ? tx.text2(data.count) : "⋯"}</div>
      </div>
      <div className="cm-main">
        {notice ? <div className="ok" role="status">{notice}</div> : null}
        {loadErr ? <div className="err">{tx.commentsFailedLoad}</div> : null}
        {data && !data.comments.length ? <p className="muted cm-empty">{tx.noCommentsYet}</p> : null}
        {data ? <ol className="cm-list root">{renderList(null)}</ol> : <p className="muted cm-empty">{tx.loadingComments}</p>}
        {enabled ? (
          replyTo === null ? <CommentForm postId={postId} parent={null} me={me} github={!!data?.github} onDone={done} onSignOut={signOut} /> : null
        ) : (
          <p className="mono muted cm-closed">{tx.commentsClosedPost}</p>
        )}
      </div>
    </section>
  );
}
