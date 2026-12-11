/**
 * Browser-side full-text search (no server CPU per query, no AI / embeddings).
 *
 * Tokenizer:
 *  - Code terms first: C++, C#, F#, .NET, node.js, std::vector, foo_bar, fooBar, a.b.c, v1.2
 *    → the whole term (lower-case) + its parts (split on . _ : / - and camelCase).
 *  - CJK runs: Intl.Segmenter('zh-Hant', word) words + character bigrams (robust when the
 *    segmenter splits a query differently from the document). Single CJK chars only when
 *    the run is one char long.
 *  - Latin words: lower-case, light plural stemming ("posts" → "post").
 * Index: inverted map token → postings [doc, fieldMask, tf]. Weights: title 10 > tags 6 >
 * headings 4 > body 1. Query tokens are AND-ed per term group; last latin token also
 * matches as a prefix (search-as-you-type).
 */

export type RawDoc = { k: string; t: string; u: string; g: string; h: string; b: string; d: number | null };
export type Hit = { doc: RawDoc; score: number; terms: string[] };

const FIELDS = ["t", "g", "h", "b"] as const;
type Field = (typeof FIELDS)[number];
const WEIGHT: Record<Field, number> = { t: 10, g: 6, h: 4, b: 1 };

const CJK = /[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/;
const CJK_RUN = /[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]+/g;
// code-ish terms: C++ C# F# .NET node.js std::vector foo_bar fooBar a/b v1.2 @scope/pkg
const CODE = /(?:\.[A-Za-z][\w]*|@?[A-Za-z_$][\w$]*(?:(?:\.|::|\/|-|#)[A-Za-z0-9_$]+)*(?:\+\+|#)?|\d+(?:\.\d+)+)/g;
const STOP = new Set(["the", "a", "an", "of", "to", "in", "and", "or", "is", "it", "on", "for", "with", "as", "at", "by", "be", "this", "that"]);

let segmenter: Intl.Segmenter | null | undefined;
function seg() {
  if (segmenter === undefined) {
    try {
      segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("zh-Hant", { granularity: "word" }) : null;
    } catch {
      segmenter = null;
    }
  }
  return segmenter;
}

function stem(w: string) {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
  return w;
}

/** Parts of a code term: fooBar_baz.qux → foo, bar, baz, qux */
export function codeParts(term: string): string[] {
  const out: string[] = [];
  for (const piece of term.split(/[._:/#@\-+]+/)) {
    if (!piece) continue;
    const camel = piece.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").split(/\s+/);
    for (const c of camel) if (c) out.push(c.toLowerCase());
  }
  return out;
}

/** Tokens of a text. Each entry is one token; duplicates are kept (term frequency). */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  if (!text) return out;
  // 1. code / latin terms
  const latin = text.replace(CJK_RUN, " ");
  for (const m of latin.matchAll(CODE)) {
    const raw = m[0];
    const lower = raw.toLowerCase();
    const parts = codeParts(raw);
    const isCode = /[._:/#@+]|[a-z][A-Z]|_/.test(raw) || parts.length > 1;
    if (isCode) {
      out.push(lower.replace(/^@/, ""));
      for (const p of parts) if (p.length > 1 && !STOP.has(p)) out.push(stem(p));
    } else if (lower.length > 1 && !STOP.has(lower)) out.push(stem(lower));
    else if (/^\d$/.test(lower)) out.push(lower);
  }
  // 2. CJK runs: segmenter words + bigrams
  for (const m of text.matchAll(CJK_RUN)) {
    const run = m[0];
    if (run.length === 1) {
      out.push(run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i++) out.push(run.slice(i, i + 2));
    const s = seg();
    if (s) for (const w of s.segment(run)) if (w.isWordLike && w.segment.length > 2) out.push(w.segment);
  }
  return out;
}

/** Query → groups of alternative tokens; a doc must match every group. */
export function queryGroups(q: string): { groups: string[][]; prefix: string | null; display: string[] } {
  const groups: string[][] = [];
  const display: string[] = [];
  let prefix: string | null = null;
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 8);
  words.forEach((w, wi) => {
    display.push(w);
    if (CJK.test(w)) {
      for (const run of w.match(CJK_RUN) ?? []) {
        if (run.length === 1) groups.push([run]);
        else for (let i = 0; i < run.length - 1; i++) groups.push([run.slice(i, i + 2)]);
      }
      const rest = w.replace(CJK_RUN, " ").trim();
      if (rest) for (const t of tokenize(rest)) groups.push([t]);
      return;
    }
    const toks = tokenize(w);
    if (!toks.length) return;
    // a code term matches as a whole OR through all its parts (first part as representative)
    const whole = toks[0];
    groups.push([...new Set([whole, ...toks.slice(1, 2)])]);
    for (const t of toks.slice(2)) groups.push([t]);
    if (wi === words.length - 1 && /^[a-z0-9]+$/i.test(w) && w.length >= 2) prefix = w.toLowerCase();
  });
  return { groups, prefix, display };
}

type Posting = [doc: number, field: number, tf: number];

export class SearchIndex {
  docs: RawDoc[] = [];
  private inv = new Map<string, Posting[]>();
  private keys: string[] | null = null;

  add(docs: RawDoc[]) {
    for (const d of docs) {
      const id = this.docs.length;
      this.docs.push(d);
      FIELDS.forEach((f, fi) => {
        const counts = new Map<string, number>();
        for (const t of tokenize(d[f])) counts.set(t, (counts.get(t) ?? 0) + 1);
        for (const [t, tf] of counts) {
          let p = this.inv.get(t);
          if (!p) this.inv.set(t, (p = []));
          p.push([id, fi, tf]);
        }
      });
    }
    this.keys = null;
  }

  private scoreToken(t: string, acc: Map<number, number>, mult = 1) {
    const p = this.inv.get(t);
    if (!p) return;
    const idf = Math.log(1 + this.docs.length / p.length);
    for (const [doc, fi, tf] of p) acc.set(doc, (acc.get(doc) ?? 0) + WEIGHT[FIELDS[fi]] * (1 + Math.log(tf)) * idf * mult);
  }

  search(q: string, limit = 30): Hit[] {
    const { groups, prefix, display } = queryGroups(q);
    if (!groups.length) return [];
    let total: Map<number, number> | null = null;
    groups.forEach((alts, gi) => {
      const acc = new Map<number, number>();
      for (const t of alts) this.scoreToken(t, acc);
      if (prefix && gi === groups.length - 1) {
        this.keys ??= [...this.inv.keys()];
        let n = 0;
        for (const k of this.keys) if (k !== prefix && k.startsWith(prefix) && n++ < 40) this.scoreToken(k, acc, 0.6);
      }
      if (total === null) total = acc;
      else {
        const next = new Map<number, number>();
        for (const [d, s] of total) if (acc.has(d)) next.set(d, s + acc.get(d)!);
        total = next;
      }
    });
    const res = [...(total ?? new Map<number, number>()).entries()].sort((a, b) => b[1] - a[1] || (this.docs[b[0]].d ?? 0) - (this.docs[a[0]].d ?? 0));
    return res.slice(0, limit).map(([d, score]) => ({ doc: this.docs[d], score, terms: display }));
  }
}

// ── highlighting ──────────────────────────────────────────────────────────────

export type Part = { text: string; hit: boolean };

function needles(terms: string[]) {
  const out = new Set<string>();
  for (const t of terms) {
    const s = t.trim();
    if (!s) continue;
    out.add(s.toLowerCase());
    if (!CJK.test(s)) for (const p of codeParts(s)) if (p.length > 1) out.add(p);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/** Split text into highlighted parts (case-insensitive substring match of query terms). */
export function highlight(text: string, terms: string[]): Part[] {
  const ns = needles(terms);
  if (!ns.length || !text) return [{ text, hit: false }];
  const lower = text.toLowerCase();
  const marks: [number, number][] = [];
  for (const n of ns) {
    let i = lower.indexOf(n);
    while (i !== -1 && marks.length < 200) {
      if (!marks.some(([a, b]) => i < b && i + n.length > a)) marks.push([i, i + n.length]);
      i = lower.indexOf(n, i + n.length);
    }
  }
  marks.sort((a, b) => a[0] - b[0]);
  const parts: Part[] = [];
  let pos = 0;
  for (const [a, b] of marks) {
    if (a > pos) parts.push({ text: text.slice(pos, a), hit: false });
    parts.push({ text: text.slice(a, b), hit: true });
    pos = b;
  }
  if (pos < text.length) parts.push({ text: text.slice(pos), hit: false });
  return parts;
}

/** ~width-char excerpt around the first match. */
export function snippet(text: string, terms: string[], width = 120) {
  const ns = needles(terms);
  const lower = text.toLowerCase();
  let at = -1;
  for (const n of ns) {
    const i = lower.indexOf(n);
    if (i !== -1 && (at === -1 || i < at)) at = i;
  }
  if (at === -1) return text.slice(0, width) + (text.length > width ? "…" : "");
  const start = Math.max(0, at - Math.floor(width / 3));
  return (start > 0 ? "…" : "") + text.slice(start, start + width) + (start + width < text.length ? "…" : "");
}

// ── loading (cached per page load) ───────────────────────────────────────────

let loading: Promise<SearchIndex> | null = null;

export function loadIndex(): Promise<SearchIndex> {
  if (!loading) {
    loading = (async () => {
      const meta = (await (await fetch("/api/search/meta")).json()) as { shards: number; generatedAt: number };
      const idx = new SearchIndex();
      const shards = await Promise.all(Array.from({ length: Math.min(50, meta.shards) }, (_, i) => fetch(`/api/search/${i}`).then((r) => r.json() as Promise<{ docs: RawDoc[] }>)));
      for (const s of shards) idx.add(s.docs ?? []);
      return idx;
    })().catch((e) => {
      loading = null;
      throw e;
    });
  }
  return loading;
}
