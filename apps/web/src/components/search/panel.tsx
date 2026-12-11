"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { highlight, loadIndex, snippet, type Hit, type SearchIndex } from "@/lib/search/engine";

const KIND: Record<string, string> = { post: "文章", page: "頁面", work: "作品" };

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
    loadIndex().then(setIdx, () => setErr("無法載入搜尋索引"));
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
          placeholder="搜尋文章、標籤、程式碼關鍵字⋯"
          aria-label="搜尋"
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls="srch-results"
          name="q"
        />
        {idx ? <span className="mono muted">{idx.docs.length} 篇</span> : <span className="mono muted">載入中⋯</span>}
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
          <div className="srch-empty muted">找不到「{q}」的相關內容。</div>
        )
      ) : compact ? (
        <div className="srch-empty muted mono">↑↓ 選擇 · Enter 開啟 · Esc 關閉 · 支援中文、C++ / .NET / camelCase / snake_case</div>
      ) : null}
    </div>
  );
}
