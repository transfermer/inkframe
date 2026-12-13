"use client";

import tx from "@locale/components/search/panel";
import { useEffect, useMemo, useRef, useState } from "react";
import { highlight, loadIndex, snippet, type Hit, type SearchIndex } from "@/lib/search/engine";

const KIND: Record<string, string> = { post: tx.posts, page: tx.pages, work: tx.works };

function Marked({ text, terms }: { text: string; terms: string[] }) {
  return (
    <>
      {highlight(text, terms).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
    </>
  );
}

/** Search box + results. Index is fetched once (cached ISR JSON) and queried in the browser. */
export function SearchPanel({ initialQuery = "", autoFocus = true, onNavigate, compact = false }: { initialQuery?: string; autoFocus?: boolean; onNavigate?: () => void; compact?: boolean }) {
  const [q, setQ] = useState(initialQuery);
  const [idx, setIdx] = useState<SearchIndex | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    loadIndex().then(setIdx, () => setErr(tx.couldntLoadSearchIndex));
  }, []);

  const hits: Hit[] = useMemo(() => (idx && q.trim() ? idx.search(q, compact ? 12 : 50) : []), [idx, q, compact]);

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(hits.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter" && hits[sel]) {
      e.preventDefault();
      onNavigate?.();
      window.location.href = hits[sel].doc.u;
    }
  }
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  return (
    <div className={`srch${compact ? " compact" : ""}`}>
      <div className="srch-in">
        <span className="mono" aria-hidden>⌕</span>
        <input
          ref={input}
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={onKey}
          placeholder={tx.searchPostsTagsCode}
          aria-label={tx.search}
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls="srch-results"
          name="q"
        />
        {idx ? <span className="mono muted">{idx.docs.length} {tx.posts2}</span> : <span className="mono muted">{tx.loading}</span>}
      </div>
      {err ? <div className="err" style={{ margin: 12 }}>{err}</div> : null}
      {q.trim() && idx ? (
        hits.length ? (
          <ol className="srch-res" id="srch-results" ref={list} role="listbox">
            {hits.map((h, i) => (
              <li key={h.doc.u} data-i={i} className={i === sel ? "on" : undefined} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)}>
                <a href={h.doc.u} onClick={() => onNavigate?.()}>
                  <div className="srch-t">
                    <span className="tag">{KIND[h.doc.k] ?? h.doc.k}</span>
                    <b><Marked text={h.doc.t} terms={h.terms} /></b>
                  </div>
                  {h.doc.g ? <div className="mono muted srch-g"><Marked text={h.doc.g} terms={h.terms} /></div> : null}
                  <p><Marked text={snippet(h.doc.b || h.doc.h, h.terms, compact ? 110 : 180)} terms={h.terms} /></p>
                </a>
              </li>
            ))}
          </ol>
        ) : (
          <div className="srch-empty muted">{tx.noResults(q)}</div>
        )
      ) : compact ? (
        <div className="srch-empty muted mono">{tx.selectEnterOpenEsc}</div>
      ) : null}
    </div>
  );
}
