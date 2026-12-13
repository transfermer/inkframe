"use client";

/**
 * Page builder (admin only). Loaded through page-builder-loader.tsx with next/dynamic
 * (ssr: false), so dnd-kit and this file never enter the Worker bundle; they ship as a
 * client chunk fetched only on /admin/pages/* for block pages.
 */
import { LANG_TAG } from "@/i18n/locale";
import tx from "@locale/components/admin/page-builder";
import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button, Dot } from "@inkframe/ui";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { BlocksView, type BlockData } from "@/components/blocks/view";
import t from "@locale/common";
import { embedSrc } from "@/lib/blocks/embed";
import { BLOCK_META, BLOCK_TYPES, cloneBlock, newBlock, parseDoc, type Block, type BlocksDoc, type BlockType } from "@/lib/blocks/types";
import { slugify } from "@/lib/slug";
import { getRevisions } from "@/server/actions/posts";
import { deletePage, previewBlocksData, restorePageRevision, savePage } from "@/server/actions/pages";
import { MediaPicker, type PickResult } from "./media-picker";

type Rev = { id: number; version: number; kind: string; title: string; note: string | null; createdAt: number };
export type BuilderOptions = { albums: { slug: string; title: string }[]; categories: { slug: string; name: string }[]; tags: { slug: string; name: string }[]; groups: string[] };
export type BuilderInitial = {
  id?: number; title: string; slug: string; source: string; status: "draft" | "published" | "scheduled"; visibility: "public" | "unlisted" | "private";
  excerpt: string | null; seoTitle: string | null; seoDescription: string | null; ogImage: string | null; showInNav: boolean; navOrder: number; updatedAt?: number | null;
};

const ROOT = "root";
type Flash = { m: { tone: "ok" | "err"; text: string }; owner: number | null; at: number };
let flashState: Flash | null = null;
const flashListeners = new Set<() => void>();
const flashGet = () => flashState;
const flashSub = (fn: () => void) => {
  flashListeners.add(fn);
  return () => flashListeners.delete(fn);
};
const flashSet = (f: Flash | null) => {
  flashState = f;
  for (const fn of flashListeners) fn();
};
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString(LANG_TAG, { hour: "2-digit", minute: "2-digit", hour12: false });

// ── tree helpers (immutable) ──────────────────────────────────────────────────

function listOf(doc: BlocksDoc, container: string): Block[] {
  if (container === ROOT) return doc.blocks;
  const [bid, ci] = container.split(":");
  const b = doc.blocks.find((x) => x.id === bid);
  return b?.columns?.[Number(ci)] ?? [];
}
function withList(doc: BlocksDoc, container: string, list: Block[]): BlocksDoc {
  if (container === ROOT) return { ...doc, blocks: list };
  const [bid, ci] = container.split(":");
  return { ...doc, blocks: doc.blocks.map((b) => (b.id === bid ? ({ ...b, columns: (b.columns ?? []).map((c, i) => (i === Number(ci) ? list : c)) } as Block) : b)) };
}
function locate(doc: BlocksDoc, id: string): { container: string; index: number } | null {
  const i = doc.blocks.findIndex((b) => b.id === id);
  if (i >= 0) return { container: ROOT, index: i };
  for (const b of doc.blocks) {
    for (const [ci, col] of (b.columns ?? []).entries()) {
      const j = col.findIndex((x) => x.id === id);
      if (j >= 0) return { container: `${b.id}:${ci}`, index: j };
    }
  }
  return null;
}
function findBlock(doc: BlocksDoc, id: string | null): Block | null {
  if (!id) return null;
  const l = locate(doc, id);
  return l ? listOf(doc, l.container)[l.index] ?? null : null;
}
function mapBlock(doc: BlocksDoc, id: string, fn: (b: Block) => Block): BlocksDoc {
  const l = locate(doc, id);
  if (!l) return doc;
  const list = [...listOf(doc, l.container)];
  list[l.index] = fn(list[l.index]);
  return withList(doc, l.container, list);
}
function allBlocks(blocks: Block[], out: Block[] = []) {
  for (const b of blocks) {
    out.push(b);
    for (const c of b.columns ?? []) allBlocks(c, out);
  }
  return out;
}

/** Prefer the innermost droppable under the pointer (a column inside a columns block). */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args).filter((h) => h.id !== args.active.id);
  if (hits.length) {
    const area = (id: string | number) => {
      const r = args.droppableRects.get(id);
      return r ? r.width * r.height : Infinity;
    };
    return [...hits].sort((a, b) => area(a.id) - area(b.id));
  }
  return closestCenter(args);
};

// ── sortable pieces ─────────────────────────────────────────────────────────

function PaletteItem({ type, onAdd }: { type: BlockType; onAdd: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `pal:${type}` });
  return (
    <button ref={setNodeRef} type="button" data-pal={type} {...attributes} {...listeners} onClick={onAdd} style={{ opacity: isDragging ? 0.4 : 1 }} title={BLOCK_META[type].hint}>
      <b style={{ display: "block" }}>{BLOCK_META[type].label}</b>
      <span className="muted" style={{ fontSize: 11 }}>{BLOCK_META[type].hint}</span>
    </button>
  );
}

function DropZone({ container, label }: { container: string; label: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: `drop:${container}` });
  return <div ref={setNodeRef} className={`pb-drop${isOver ? " over" : ""}`} data-drop={container}>{label}</div>;
}

function summary(b: Block): string {
  switch (b.type) {
    case "hero": return b.props.title;
    case "richtext": return b.props.source.replace(/\s+/g, " ").slice(0, 60);
    case "image": return b.props.alt || b.props.src || tx.noImageSelected;
    case "photos": return b.props.album ? tx.album(b.props.album) : tx.allAlbums;
    case "works": return tx.worksCount(b.props.limit, b.props.featuredOnly ? tx.featured : "");
    case "posts": return [b.props.category && tx.category(b.props.category), b.props.tag && `#${b.props.tag}`, tx.posts(b.props.count)].filter(Boolean).join(" · ");
    case "links": return b.props.group ? tx.group(b.props.group) : tx.allLinks;
    case "cta": return `${b.props.title} → ${b.props.label}`;
    case "columns": return tx.columns(b.props.count);
    case "spacer": return `${b.props.size}px${b.props.line ? tx.divider : ""}`;
    case "embed": return b.props.url || tx.noUrlSet;
  }
}

function SortableBlock(props: {
  b: Block; selected: string | null; nested?: boolean; onSelect: (id: string | null) => void; onMove: (id: string, d: -1 | 1) => void; onDup: (id: string) => void; onDel: (id: string) => void;
  settings: (b: Block) => ReactNode; children?: ReactNode;
}) {
  const { b, selected } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({ id: b.id });
  const open = selected === b.id;
  return (
    <div
      ref={setNodeRef}
      className={`pb-blk${open ? " sel" : ""}${isOver ? " over" : ""}`}
      data-blk={b.type}
      data-blk-id={b.id}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
    >
      <div className="pb-bh" onClick={() => props.onSelect(open ? null : b.id)}>
        <span className="pb-handle" {...attributes} {...listeners} aria-label={tx.dragReorder(BLOCK_META[b.type].label)} onClick={(e) => e.stopPropagation()}>⠿</span>
        <b>{BLOCK_META[b.type].label}<span className="muted" style={{ fontWeight: 400, marginLeft: 8 }}>{summary(b)}</span></b>
        <button type="button" title={tx.moveUp} aria-label={tx.moveUp} onClick={(e) => { e.stopPropagation(); props.onMove(b.id, -1); }}>↑</button>
        <button type="button" title={tx.moveDown} aria-label={tx.moveDown} onClick={(e) => { e.stopPropagation(); props.onMove(b.id, 1); }}>↓</button>
        <button type="button" title={tx.duplicate} aria-label={tx.duplicate} onClick={(e) => { e.stopPropagation(); props.onDup(b.id); }}>⧉</button>
        <button type="button" title={tx.delete} aria-label={tx.deleteBlock} onClick={(e) => { e.stopPropagation(); props.onDel(b.id); }}>✕</button>
      </div>
      {open ? <div className="pb-bb">{props.settings(b)}</div> : null}
      {props.children}
    </div>
  );
}

// ── editor ─────────────────────────────────────────────────────────────────────

export default function PageBuilder({ initial, revisions: initialRevs, options, tz }: { initial: BuilderInitial; revisions: Rev[]; options: BuilderOptions; tz: string }) {
  const e = t.admin.editor;
  const [id, setId] = useState(initial.id);
  const idRef = useRef(initial.id);
  useEffect(() => {
    idRef.current = id;
  }, [id]);
  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  const [slugTouched, setSlugTouched] = useState(!!initial.id);
  const [doc, setDoc] = useState<BlocksDoc>(() => parseDoc(initial.source));
  const [status, setStatus] = useState(initial.status);
  const [visibility, setVisibility] = useState(initial.visibility);
  const [excerpt, setExcerpt] = useState(initial.excerpt ?? "");
  const [seoTitle, setSeoTitle] = useState(initial.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(initial.seoDescription ?? "");
  const [ogImage, setOgImage] = useState(initial.ogImage ?? "");
  const [showInNav, setShowInNav] = useState(initial.showInNav);
  const [navOrder, setNavOrder] = useState(initial.navOrder);
  const [revs, setRevs] = useState<Rev[]>(initialRevs);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(initial.updatedAt ?? null);
  // A publish revalidates the site; Next then refreshes the route the URL now names (/admin/pages/<id> after the
  // first save of a new page), which remounts this component. The status line lives in a module store so it
  // survives that remount; it is shown only for the page it belongs to.
  const flash = useSyncExternalStore(flashSub, flashGet, flashGet);
  const msg = flash && flash.owner === (id ?? null) ? flash.m : null;
  const setMsg = useCallback((m: Flash["m"] | null, owner?: number | null) => flashSet(m ? { m, owner: owner === undefined ? (idRef.current ?? null) : owner, at: Date.now() } : null), []);
  useEffect(() => {
    const f = flashGet();
    if (f && Date.now() - f.at > 10_000) flashSet(null);
  }, []);
  const [dragLabel, setDragLabel] = useState<string | null>(null);
  const [picker, setPicker] = useState<null | ((r: PickResult | null) => void)>(null);
  const [data, setData] = useState<Record<string, BlockData>>({});
  const [compiled, setCompiled] = useState<Record<string, string>>({}); // richtext source → hast JSON
  const savingRef = useRef(false);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const edit = useCallback((fn: (d: BlocksDoc) => BlocksDoc) => {
    setDoc((d) => fn(d));
    setDirty(true);
  }, []);
  const setProps = (bid: string, patch: Record<string, unknown>) => edit((d) => mapBlock(d, bid, (b) => ({ ...b, props: { ...b.props, ...patch } }) as Block));
  const pickImage = () => new Promise<PickResult | null>((resolve) => setPicker(() => resolve));

  // ── rich text: compile in the browser (same compiler as posts), cached by source
  const sources = useMemo(() => allBlocks(doc.blocks).filter((b) => b.type === "richtext").map((b) => (b.type === "richtext" ? b.props.source : "")), [doc]);
  const compile = useCallback(async (list: string[]) => {
    const { compileContent } = await import("@/lib/mdx/compile");
    const out: Record<string, string> = {};
    for (const src of list) out[src] = src.trim() ? JSON.stringify((await compileContent(src, "mdx")).hast) : "";
    return out;
  }, []);
  useEffect(() => {
    const todo = sources.filter((s) => !(s in compiled));
    if (!todo.length) return;
    const h = setTimeout(() => {
      compile(todo).then((r) => setCompiled((c) => ({ ...c, ...r }))).catch(() => undefined);
    }, 350);
    return () => clearTimeout(h);
  }, [sources, compiled, compile]);

  // ── data for dynamic blocks (server action, debounced on their settings)
  const dataKey = useMemo(() => JSON.stringify(allBlocks(doc.blocks).filter((b) => ["posts", "works", "photos", "links"].includes(b.type)).map((b) => [b.id, b.type, b.props])), [doc]);
  useEffect(() => {
    if (dataKey === "[]") return;
    const h = setTimeout(() => {
      previewBlocksData(JSON.stringify({ v: 1, blocks: JSON.parse(dataKey).map(([bid, type, props]: [string, string, unknown]) => ({ id: bid, type, props })) })).then((r) => {
        if (r.ok) setData(r.data);
      });
    }, 500);
    return () => clearTimeout(h);
  }, [dataKey]);
  useEffect(() => {
    const fn = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !picker) setSelected(null);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [picker]);

  const previewDoc = useMemo<BlocksDoc>(() => {
    const fix = (b: Block): Block => {
      if (b.type === "richtext") return { ...b, props: { ...b.props, hast: compiled[b.props.source] || null } };
      if (b.type === "embed") return { ...b, props: { ...b.props, src: embedSrc(b.props.url) ?? "" } };
      return b.columns ? ({ ...b, columns: b.columns.map((c) => c.map(fix)) } as Block) : b;
    };
    return { v: 1, blocks: doc.blocks.map(fix) };
  }, [doc, compiled]);

  // ── structure ops
  const insert = (type: BlockType, at?: { container: string; index: number }) => {
    const nb = newBlock(type);
    edit((d) => {
      let target = at;
      if (!target) {
        const sel = selected ? locate(d, selected) : null;
        const selB = findBlock(d, selected);
        if (selB?.type === "columns" && type !== "columns") target = { container: `${selB.id}:0`, index: (selB.columns?.[0] ?? []).length };
        else target = sel ? { container: sel.container, index: sel.index + 1 } : { container: ROOT, index: d.blocks.length };
      }
      if (type === "columns" && target.container !== ROOT) target = { container: ROOT, index: d.blocks.length };
      const list = [...listOf(d, target.container)];
      list.splice(target.index, 0, nb);
      return withList(d, target.container, list);
    });
    setSelected(nb.id);
  };
  const move = (bid: string, dir: -1 | 1) =>
    edit((d) => {
      const l = locate(d, bid);
      if (!l) return d;
      const list = listOf(d, l.container);
      const to = l.index + dir;
      if (to < 0 || to >= list.length) return d;
      return withList(d, l.container, arrayMove(list, l.index, to));
    });
  const dup = (bid: string) =>
    edit((d) => {
      const l = locate(d, bid);
      if (!l) return d;
      const list = [...listOf(d, l.container)];
      list.splice(l.index + 1, 0, cloneBlock(list[l.index]));
      return withList(d, l.container, list);
    });
  const del = (bid: string) => {
    const b = findBlock(doc, bid);
    if (b?.type === "columns" && b.columns?.some((c) => c.length) && !confirm(tx.deletingColumnsBlockAlso)) return;
    edit((d) => {
      const l = locate(d, bid);
      if (!l) return d;
      return withList(d, l.container, listOf(d, l.container).filter((x) => x.id !== bid));
    });
    if (selected === bid) setSelected(null);
  };

  function onDragStart(ev: DragStartEvent) {
    const aid = String(ev.active.id);
    setDragLabel(aid.startsWith("pal:") ? BLOCK_META[aid.slice(4) as BlockType].label : BLOCK_META[findBlock(doc, aid)?.type ?? "richtext"].label);
  }
  function onDragEnd(ev: DragEndEvent) {
    setDragLabel(null);
    const aid = String(ev.active.id);
    const oid = ev.over ? String(ev.over.id) : null;
    if (!oid || aid === oid) return;
    const target = oid.startsWith("drop:") ? { container: oid.slice(5), index: listOf(doc, oid.slice(5)).length } : locate(doc, oid);
    if (!target) return;
    if (aid.startsWith("pal:")) return insert(aid.slice(4) as BlockType, target);
    const from = locate(doc, aid);
    if (!from) return;
    const moving = listOf(doc, from.container)[from.index];
    if (target.container !== ROOT && (moving.type === "columns" || target.container.startsWith(aid + ":"))) {
      setMsg({ tone: "err", text: tx.columnsBlockCantPlaced });
      return;
    }
    edit((d) => {
      if (from.container === target.container) return withList(d, from.container, arrayMove(listOf(d, from.container), from.index, target.index));
      const d2 = withList(d, from.container, listOf(d, from.container).filter((x) => x.id !== aid));
      const list = [...listOf(d2, target.container)];
      list.splice(Math.min(target.index, list.length), 0, moving);
      return withList(d2, target.container, list);
    });
  }

  // ── save / publish
  const doSave = useCallback(
    async (intent: "autosave" | "save" | "publish" | "unpublish") => {
      if (savingRef.current) return;
      savingRef.current = true;
      setSaving(true);
      if (intent !== "autosave") setMsg(null);
      try {
        const need = sources.filter((s) => s.trim() && !compiled[s]);
        const fresh = need.length ? await compile(need) : {};
        const cache = { ...compiled, ...fresh };
        if (need.length) setCompiled(cache);
        const fix = (b: Block): Block => {
          if (b.type === "richtext") return { ...b, props: { source: b.props.source, hast: b.props.source.trim() ? cache[b.props.source] || null : null } };
          return b.columns ? ({ ...b, columns: b.columns.map((c) => c.map(fix)) } as Block) : b;
        };
        const out: BlocksDoc = { v: 1, blocks: doc.blocks.map(fix) };
        const r = await savePage({
          id, title, slug: slug || slugify(title), type: "blocks", source: JSON.stringify(out), hast: null, excerpt: excerpt || null,
          seoTitle: seoTitle || null, seoDescription: seoDescription || null, ogImage: ogImage || null, visibility, showInNav, navOrder, intent,
        });
        if (!r.ok) {
          setMsg({ tone: "err", text: r.error });
          return;
        }
        if (!id) window.history.replaceState(null, "", `/admin/pages/${r.data.id}`);
        setId(r.data.id);
        setSlug(r.data.slug);
        setSlugTouched(true);
        setStatus(r.data.status);
        setSavedAt(r.data.updatedAt);
        setDirty(false);
        if (intent !== "autosave") {
          setMsg({ tone: "ok", text: intent === "publish" ? tx.publishedVPageRegenerated(r.data.version) : intent === "unpublish" ? tx.switchedDraft : tx.savedV(r.data.version) }, r.data.id);
          const list = await getRevisions("page", r.data.id);
          if (list.ok) setRevs(list.data);
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [id, title, slug, doc, excerpt, seoTitle, seoDescription, ogImage, visibility, showInNav, navOrder, sources, compiled, compile, setMsg],
  );

  // autosave (drafts every 60 s; for published pages only a revision is written)
  useEffect(() => {
    if (!dirty || !id) return;
    const h = setTimeout(() => void doSave("autosave"), 60_000);
    return () => clearTimeout(h);
  }, [dirty, id, doc, doSave]);
  useEffect(() => {
    if (!dirty) return;
    const fn = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [dirty]);

  async function restore(rev: Rev) {
    if (!id || !confirm(tx.restoreVCurrentContent(rev.version))) return;
    const r = await restorePageRevision(rev.id);
    if (!r.ok) return setMsg({ tone: "err", text: r.error });
    setTitle(r.data.title);
    setDoc(parseDoc(r.data.source));
    setSelected(null);
    setDirty(false);
    setMsg({ tone: "ok", text: tx.restoredV(rev.version, status === "published" ? tx.publicPageRegenerated : "") });
    const list = await getRevisions("page", id);
    if (list.ok) setRevs(list.data);
  }

  // ── per-block settings
  const field = (b: Block, k: string, label: string, opt: { textarea?: boolean; type?: string; placeholder?: string; pick?: boolean; list?: string } = {}) => {
    const v = (b.props as Record<string, unknown>)[k];
    const common = { name: k, value: String(v ?? ""), placeholder: opt.placeholder, onChange: (ev: { target: { value: string } }) => setProps(b.id, { [k]: opt.type === "number" ? Number(ev.target.value) : ev.target.value }) };
    return (
      <label className="fld v" key={k}>
        <span>{label}</span>
        {opt.textarea ? (
          <textarea className="textarea code" style={{ minHeight: k === "source" ? 220 : 80 }} spellCheck={false} {...common} />
        ) : (
          <span style={{ display: "flex", gap: 6 }}>
            <input className="input" type={opt.type ?? "text"} list={opt.list} {...common} />
            {opt.pick ? <Button small type="button" onClick={async () => { const p = await pickImage(); if (p) setProps(b.id, { [k]: p.src, ...(b.type === "image" && !(b.props as { alt: string }).alt ? { alt: p.alt } : {}) }); }}>{tx.selected}</Button> : null}
          </span>
        )}
      </label>
    );
  };
  const check = (b: Block, k: string, label: string) => (
    <label key={k} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
      <input type="checkbox" name={k} checked={!!(b.props as Record<string, unknown>)[k]} onChange={(ev) => setProps(b.id, { [k]: ev.target.checked })} /> {label}
    </label>
  );
  const select = (b: Block, k: string, label: string, opts: [string, string][], num = false) => (
    <label className="fld v" key={k}>
      <span>{label}</span>
      <select className="select" name={k} value={String((b.props as Record<string, unknown>)[k] ?? "")} onChange={(ev) => setProps(b.id, { [k]: num ? Number(ev.target.value) : ev.target.value })}>
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  const settings = (b: Block): ReactNode => {
    switch (b.type) {
      case "hero":
        return [field(b, "kicker", tx.eyebrow), field(b, "title", tx.titleLineBreaksAllowed, { textarea: true }), field(b, "subtitle", tx.subtitle, { textarea: true }), field(b, "image", tx.imageOptional, { pick: true, placeholder: tx.mHttps })];
      case "richtext":
        return [field(b, "source", tx.contentMarkdownMdx, { textarea: true }), <p key="h" className="help" style={{ margin: 0 }}>{tx.supportsGfmMdxComponents} <code>&lt;Note&gt;</code>{tx.compiledBrowserThenSanitised}</p>];
      case "image":
        return [field(b, "src", tx.image, { pick: true, placeholder: tx.mHttps }), field(b, "alt", tx.altText), field(b, "caption", tx.caption), field(b, "href", tx.linkOptional), select(b, "width", tx.width, [["wide", tx.wide], ["full", tx.fullWidth], ["narrow", tx.narrow]])];
      case "photos":
        return [field(b, "title", tx.title), select(b, "album", tx.album2, [["", tx.allPublicAlbums], ...options.albums.map((a) => [a.slug, a.title] as [string, string])]), field(b, "limit", tx.photos, { type: "number" })];
      case "works":
        return [field(b, "title", tx.title), field(b, "limit", tx.count, { type: "number" }), check(b, "featuredOnly", tx.featuredOnly)];
      case "posts":
        return [
          field(b, "title", tx.title),
          select(b, "category", tx.category2, [["", tx.any], ...options.categories.map((c) => [c.slug, c.name] as [string, string])]),
          select(b, "tag", tx.tag, [["", tx.any], ...options.tags.map((c) => [c.slug, c.name] as [string, string])]),
          field(b, "count", tx.posts2, { type: "number" }),
        ];
      case "links":
        return [field(b, "title", tx.title), select(b, "group", tx.group2, [["", tx.all], ...options.groups.filter(Boolean).map((g) => [g, g] as [string, string])])];
      case "cta":
        return [field(b, "title", tx.title), field(b, "text", tx.caption, { textarea: true }), field(b, "label", tx.buttonText), field(b, "href", tx.buttonLink, { placeholder: tx.aboutHttps }), check(b, "dark", tx.dark)];
      case "columns":
        return [
          select(b, "count", tx.columns2, [["2", tx.n2Columns], ["3", tx.n3Columns]], true),
          select(b, "ratio", tx.ratio, [["equal", tx.equal], ["wide-left", tx.leftWide], ["wide-right", tx.rightWide]]),
          <p key="h" className="help" style={{ margin: 0 }}>{tx.dragBlocksIntoColumns}</p>,
        ];
      case "spacer":
        return [field(b, "size", tx.heightPx, { type: "number" }), check(b, "line", tx.showDivider)];
      case "embed": {
        const ok = !b.props.url || !!embedSrc(b.props.url);
        return [
          field(b, "url", tx.url, { placeholder: "https://www.youtube.com/watch?v=…" }),
          field(b, "title", tx.titleAccessibility),
          select(b, "ratio", tx.ratio, [["16:9", "16:9"], ["4:3", "4:3"], ["1:1", "1:1"]]),
          <p key="h" className={ok ? "help" : "err"} style={{ margin: 0 }}>{ok ? tx.allowlistYoutubeNocookieVimeo : tx.urlNotSupportedOnly}</p>,
        ];
      }
    }
  };

  const blockList = (list: Block[], container: string, nested: boolean): ReactNode => (
    <SortableContext id={container} items={list.map((b) => b.id)} strategy={verticalListSortingStrategy}>
      {list.map((b) => (
        <SortableBlock key={b.id} b={b} nested={nested} selected={selected} onSelect={setSelected} onMove={move} onDup={dup} onDel={del} settings={settings}>
          {b.type === "columns" ? (
            <div className="pb-cols" style={{ gridTemplateColumns: `repeat(${b.props.count}, minmax(0, 1fr))`, padding: 8 }}>
              {(b.columns ?? []).slice(0, b.props.count).map((col, ci) => (
                <div className="pb-col" key={ci} data-col={`${b.id}:${ci}`}>
                  <div className="mono muted">{tx.column(ci + 1)}</div>
                  {blockList(col, `${b.id}:${ci}`, true)}
                  <DropZone container={`${b.id}:${ci}`} label={tx.dragBlocksIntoColumn} />
                </div>
              ))}
            </div>
          ) : null}
        </SortableBlock>
      ))}
    </SortableContext>
  );

  // keep the columns array in sync with the chosen count
  useEffect(() => {
    const bad = doc.blocks.some((b) => b.type === "columns" && (b.columns?.length ?? 0) < b.props.count);
    if (bad) setDoc((d) => ({ ...d, blocks: d.blocks.map((b) => (b.type === "columns" && (b.columns?.length ?? 0) < b.props.count ? ({ ...b, columns: [...(b.columns ?? []), ...Array.from({ length: b.props.count - (b.columns?.length ?? 0) }, () => [])] } as Block) : b)) }));
  }, [doc]);

  const statusText = saving ? e.saving : dirty ? e.unsaved : savedAt ? tx.saved(hhmm(savedAt)) : e.unsaved;
  const viewHref = status === "published" ? `/${slug}` : id ? `/admin/preview/page/${id}` : undefined;
  const sel = findBlock(doc, selected);

  return (
    <div className="pb-wrap">
      <div className="top">
        <span className="crumb">{t.admin.nav.pages} {tx.blockEditor}{id ? ` / #${id}` : tx.new}</span>
        <div className="acts">
          <span className="status"><Dot tone={status === "published" ? "on" : "off"} />{t.admin.status[status]} · {statusText}</span>
          {viewHref ? <a className="btn" href={viewHref} target="_blank" rel="noreferrer">{status === "published" ? tx.site : t.admin.actions.preview}</a> : null}
          <Button disabled={saving} onClick={() => doSave("save")}>{t.admin.actions.save}</Button>
          <Button primary disabled={saving} onClick={() => doSave("publish")}>{status === "published" ? t.admin.actions.update : t.admin.actions.publish}</Button>
        </div>
      </div>
      <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragLabel(null)}>
        <div className="pb">
          <aside className="pb-pal" aria-label={tx.blocks}>
            <div className="mono muted">{tx.addBlockClickDrag}</div>
            {BLOCK_TYPES.map((type) => <PaletteItem key={type} type={type} onAdd={() => insert(type)} />)}
            <div className="mono muted" style={{ marginTop: 16 }}>{tx.pageSettings}</div>
            <label className="fld v"><span>{e.url}</span><input name="page-slug" value={slug} onChange={(ev) => { setSlug(ev.target.value); setSlugTouched(true); setDirty(true); }} /></label>
            <label className="fld v">
              <span>{e.visibility}</span>
              <select value={visibility} onChange={(ev) => { setVisibility(ev.target.value as typeof visibility); setDirty(true); }}>
                {(["public", "unlisted", "private"] as const).map((v) => <option key={v} value={v}>{t.admin.visibility[v]}</option>)}
              </select>
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={showInNav} onChange={(ev) => { setShowInNav(ev.target.checked); setDirty(true); }} /> {tx.showNavigation} <input type="number" className="input" style={{ width: 56, padding: "2px 4px" }} value={navOrder} onChange={(ev) => { setNavOrder(Number(ev.target.value)); setDirty(true); }} aria-label={tx.order} /></label>
            <label className="fld v"><span>{e.metaTitle}</span><input value={seoTitle} placeholder={title} onChange={(ev) => { setSeoTitle(ev.target.value); setDirty(true); }} /></label>
            <label className="fld v"><span>{e.metaDescription}</span><textarea rows={3} value={seoDescription} onChange={(ev) => { setSeoDescription(ev.target.value); setDirty(true); }} /></label>
            <label className="fld v"><span>{e.excerpt}</span><textarea rows={2} value={excerpt} onChange={(ev) => { setExcerpt(ev.target.value); setDirty(true); }} /></label>
            <label className="fld v"><span>{e.ogImage}</span><input value={ogImage} placeholder={tx.mediaShortCodeUrl} onChange={(ev) => { setOgImage(ev.target.value); setDirty(true); }} /></label>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {status !== "draft" ? <Button small ghost disabled={saving} onClick={() => doSave("unpublish")}>{t.admin.actions.unpublish}</Button> : null}
              {id ? (
                <Button small ghost onClick={async () => {
                  if (!confirm(tx.moveTrashRestoreDelete)) return;
                  const r = await deletePage(id);
                  if (r.ok) window.location.href = "/admin/pages";
                  else setMsg({ tone: "err", text: r.error });
                }}>{t.admin.actions.delete}</Button>
              ) : null}
            </div>
            <div className="mono muted" style={{ marginTop: 16 }}>{tx.revisions}</div>
            <div className="pb-revs">
              {revs.length ? revs.slice(0, 12).map((r, i) => (
                <div className="ver" key={r.id}>
                  <span>v{r.version} · {i === 0 ? e.current : r.note || { manual: tx.manualSave, autosave: tx.autosave, publish: tx.publish, restore: tx.restore }[r.kind] || r.kind}</span>
                  {i > 0 ? <button type="button" className="ver-restore" title={tx.oneClickRestoreV(r.version)} aria-label={tx.restoreV(r.version)} onClick={() => void restore(r)}>↺</button> : null}
                  <span className="mono">{hhmm(r.createdAt)}</span>
                </div>
              )) : <p className="help">{tx.revisionsAppearHereAfter}</p>}
            </div>
          </aside>

          <div className="pb-list">
            <textarea
              className="title pb-title"
              rows={1}
              value={title}
              placeholder={tx.pageTitle}
              aria-label={tx.pageTitle}
              onChange={(ev) => { setTitle(ev.target.value); if (!slugTouched) setSlug(slugify(ev.target.value)); setDirty(true); }}
            />
            {msg ? <div className={msg.tone === "err" ? "err" : "ok"} role="status">{msg.text}</div> : null}
            {blockList(doc.blocks, ROOT, false)}
            <DropZone container={ROOT} label={doc.blocks.length ? tx.dragBlocksHereEnd : tx.clickDragBlockFrom} />
            {sel ? <p className="help">{tx.selectedPressEscDeselect(BLOCK_META[sel.type].label)}</p> : null}
          </div>

          <div className="pb-prev" aria-label={tx.livePreview}>
            <div className="pb-prev-h mono">{tx.livePreviewScaledFrom}</div>
            <div className="pb-prev-in" data-testid="pb-preview">
              <BlocksView doc={previewDoc} data={data} tz={tz} preview />
            </div>
          </div>
        </div>
        <DragOverlay>{dragLabel ? <div className="pb-blk sel" style={{ padding: "8px 12px", fontWeight: 700, fontSize: 13 }}>{dragLabel}</div> : null}</DragOverlay>
      </DndContext>
      {picker ? <MediaPicker onClose={(r) => { picker(r); setPicker(null); }} /> : null}
    </div>
  );
}
