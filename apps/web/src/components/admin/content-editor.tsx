"use client";

import { LANG_TAG } from "@/i18n/locale";
import tx from "@locale/components/admin/content-editor";
import type { MDXEditorMethods } from "@mdxeditor/editor";
import { Button, Dot, Panel, ScoreBar } from "@inkframe/ui";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import t from "@locale/common";
import { seoScore } from "@/lib/seo";
import { slugify } from "@/lib/slug";
import { savePost, getRevisions, getRevisionSource, restoreRevision, deletePost } from "@/server/actions/posts";
import { savePage, restorePageRevision, deletePage } from "@/server/actions/pages";
import { uploadMedia } from "@/server/actions/media";
import { MediaPicker, type PickResult } from "./media-picker";

const MdxPane = dynamic(() => import("./mdx-pane"), {
  ssr: false,
  loading: () => <div className="ed-loading">{t.admin.editor.loading}</div>,
});

type Rev = { id: number; version: number; kind: string; title: string; note: string | null; createdAt: number };
type Cat = { id: number; name: string; parentId: number | null };

export type EditorInitial = {
  id?: number;
  title: string;
  slug: string;
  source: string;
  /** posts: md | mdx; pages: mdx | markdown | html */
  format: string;
  status: "draft" | "published" | "scheduled";
  visibility: "public" | "unlisted" | "private";
  publishedAt: number | null;
  excerpt: string | null;
  categoryId?: number | null;
  tags?: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  ogImage: string | null;
  cover?: string | null;
  showInNav?: boolean;
  navOrder?: number;
  updatedAt?: number | null;
  commentsEnabled?: boolean;
  ogAuto?: string | null;
  ogAutoKey?: string | null;
};

type Props = {
  kind: "post" | "page";
  initial: EditorInitial;
  categories?: Cat[];
  revisions: Rev[];
  canPublish: boolean;
  canDelete: boolean;
  /** Browser OG card generation (posts): site title + host for the card; skipped without upload permission. */
  og?: { site: string; host: string; canUpload: boolean };
  /** Phase 4: page views of this post (shown with analytics.view). */
  views?: { total: number; d30: number; u30: number } | null;
};

const toLocalInput = (ms: number | null) => {
  if (!ms) return "";
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString(LANG_TAG, { hour: "2-digit", minute: "2-digit", hour12: false });

function catTree(cats: Cat[]) {
  const out: { id: number; label: string }[] = [];
  const walk = (parent: number | null, depth: number, path: string) => {
    for (const c of cats.filter((x) => (x.parentId ?? null) === parent)) {
      const label = path ? `${path} › ${c.name}` : c.name;
      out.push({ id: c.id, label: `${tx.text.repeat(depth)}${label}` });
      if (depth < 6) walk(c.id, depth + 1, label);
    }
  };
  walk(null, 0, "");
  return out;
}

export function ContentEditor({ kind, initial, categories = [], revisions: initialRevs, canPublish, canDelete, og, views }: Props) {
  const e = t.admin.editor;
  const editorRef = useRef<MDXEditorMethods | null>(null);
  const [id, setId] = useState(initial.id);
  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  const [slugTouched, setSlugTouched] = useState(!!initial.id);
  const [format, setFormat] = useState(initial.format);
  const [source, setSource] = useState(initial.source);
  const [status, setStatus] = useState(initial.status);
  const [visibility, setVisibility] = useState(initial.visibility);
  const [publishAt, setPublishAt] = useState(initial.status === "scheduled" ? toLocalInput(initial.publishedAt) : "");
  const [excerpt, setExcerpt] = useState(initial.excerpt ?? "");
  const [categoryId, setCategoryId] = useState<number | null>(initial.categoryId ?? null);
  const [tags, setTags] = useState<string[]>(initial.tags ?? []);
  const [tagDraft, setTagDraft] = useState<string | null>(null);
  const [seoTitle, setSeoTitle] = useState(initial.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(initial.seoDescription ?? "");
  const [ogImage, setOgImage] = useState(initial.ogImage ?? "");
  const [cover, setCover] = useState(initial.cover ?? "");
  const [showInNav, setShowInNav] = useState(!!initial.showInNav);
  const [navOrder, setNavOrder] = useState(initial.navOrder ?? 0);
  const [commentsEnabled, setCommentsEnabled] = useState(initial.commentsEnabled ?? true);
  const [ogAuto, setOgAuto] = useState(initial.ogAuto ?? null);
  const [ogAutoKey, setOgAutoKey] = useState(initial.ogAutoKey ?? null);
  const [revs, setRevs] = useState<Rev[]>(initialRevs);
  const [dirty, setDirty] = useState(false);
  const [liveDirty, setLiveDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(initial.updatedAt ?? null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [diff, setDiff] = useState<{ rev: Rev; parts: { added?: boolean; removed?: boolean; value: string }[] } | null>(null);
  const [picker, setPicker] = useState<null | ((r: PickResult | null) => void)>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [, startTransition] = useTransition();
  const savingRef = useRef(false);

  const isHtml = kind === "page" && format === "html";
  const isMdx = format === "mdx";
  const compileType = (kind === "post" ? (format === "md" ? "md" : "mdx") : format === "markdown" ? "markdown" : format) as "md" | "mdx" | "markdown" | "html";

  const touch = () => {
    setDirty(true);
    if (status !== "draft") setLiveDirty(true);
  };

  const currentSource = useCallback(() => (isHtml ? source : editorRef.current?.getMarkdown() ?? source), [isHtml, source]);

  const doSave = useCallback(
    async (intent: "autosave" | "save" | "publish" | "unpublish") => {
      if (savingRef.current) return;
      savingRef.current = true;
      setSaving(true);
      setMsg(null);
      try {
        const md = currentSource();
        const { compileContent } = await import("@/lib/mdx/compile");
        const compiled = await compileContent(md, compileType);
        const hast = JSON.stringify(compiled.hast);
        const publishMs = publishAt ? new Date(publishAt).getTime() : null;
        // OG card drawn in the browser when no explicit OG image is set and the title changed.
        let ogPatch: { ogAuto?: string | null; ogAutoKey?: string | null } = {};
        let ogNote: string | null = null;
        if (kind === "post" && og?.canUpload && intent !== "autosave" && intent !== "unpublish" && !ogImage.trim()) {
          const { ogKey, renderOgCard, ogUploadForm } = await import("@/lib/client/og");
          const key = ogKey(title.trim() || tx.untitled, og.site);
          if (key !== ogAutoKey || !ogAuto) {
            try {
              const day = new Date().toISOString().slice(0, 10);
              const blob = await renderOgCard({ title, site: og.site, host: day, meta: tx.minRead(og.host, compiled.readingMinutes) });
              const up = await uploadMedia(ogUploadForm(blob, slug || slugify(title), title.trim() || tx.untitled));
              if (up.ok) ogPatch = { ogAuto: up.data.shortId, ogAutoKey: key };
              else ogNote = tx.ogImageNotGenerated(up.error);
            } catch (err) {
              ogNote = tx.ogImageNotGenerated(err instanceof Error ? err.message : tx.unknownError);
            }
          }
        }
        const common = {
          id, title, slug: slug || slugify(title), source: md, hast,
          excerpt: excerpt || compiled.excerpt, seoTitle, seoDescription, ogImage, visibility, intent,
        };
        const res =
          kind === "post"
            ? await savePost({ ...common, format: format as "md" | "mdx", readingMinutes: compiled.readingMinutes, categoryId, tags, cover, publishAt: publishMs, commentsEnabled, ...ogPatch })
            : await savePage({ ...common, type: format as "mdx" | "markdown" | "html", showInNav, navOrder });
        if (!res.ok) {
          setMsg({ tone: "err", text: res.error });
          return;
        }
        const d = res.data;
        if (ogPatch.ogAuto) {
          setOgAuto(ogPatch.ogAuto);
          setOgAutoKey(ogPatch.ogAutoKey ?? null);
        }
        if (!id) {
          setId(d.id);
          window.history.replaceState(null, "", `/admin/${kind}s/${d.id}`);
        }
        setSlug(d.slug);
        // once saved, the URL no longer follows title edits (avoids silently moving a live post)
        setSlugTouched(true);
        setStatus(d.status);
        setSavedAt(d.updatedAt);
        setDirty(false);
        if (intent !== "autosave") setLiveDirty(false);
        else if (d.status !== "draft") setLiveDirty(true);
        if (intent === "publish") setMsg({ tone: "ok", text: d.status === "scheduled" ? tx.scheduledWillPublishRegenerate : tx.publishedPublicPagesMarked });
        if (intent === "unpublish") setMsg({ tone: "ok", text: tx.unpublished });
        if (ogNote) setMsg({ tone: "err", text: ogNote });
        const r = await getRevisions(kind, d.id);
        if (r.ok) setRevs(r.data);
      } catch (err) {
        setMsg({ tone: "err", text: err instanceof Error ? tx.compileFailed(err.message) : tx.saveFailed });
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [categoryId, commentsEnabled, compileType, cover, currentSource, excerpt, format, id, kind, navOrder, og, ogAuto, ogAutoKey, ogImage, publishAt, seoDescription, seoTitle, showInNav, slug, tags, title, visibility],
  );

  // Autosave every 20 s while dirty.
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => {
      if (title.trim() || currentSource().trim()) void doSave("autosave");
    }, 20_000);
    return () => clearTimeout(timer);
  }, [dirty, doSave, title, currentSource]);

  // Ctrl/Cmd+S
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === "s") {
        ev.preventDefault();
        void doSave(status === "draft" ? "save" : canPublish ? "publish" : "save");
      }
    };
    const onLeave = (ev: BeforeUnloadEvent) => {
      if (dirty) ev.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [doSave, dirty, status, canPublish]);

  const seo = useMemo(
    () => seoScore({ title, seoTitle, description: seoDescription || excerpt, slug, source, hasOg: !!(ogImage || cover || ogAuto || og?.canUpload) }),
    [title, seoTitle, seoDescription, excerpt, slug, source, ogImage, cover, ogAuto, og],
  );

  const pickImage = useCallback(() => new Promise<PickResult | null>((resolve) => setPicker(() => resolve)), []);

  async function openDiff(rev: Rev) {
    const r = await getRevisionSource(rev.id);
    if (!r.ok) return setMsg({ tone: "err", text: r.error });
    const { diffLines } = await import("diff");
    setDiff({ rev, parts: diffLines(r.data.source, currentSource()) });
  }

  async function doRestore(rev: Rev) {
    if (!id) return;
    const r = kind === "post" ? await restoreRevision(rev.id) : await restorePageRevision(rev.id);
    if (!r.ok) return setMsg({ tone: "err", text: r.error });
    setTitle(r.data.title);
    setSource(r.data.source);
    if (!isHtml) {
      editorRef.current?.setMarkdown(r.data.source);
      setEditorKey((k) => k + 1);
    }
    setDiff(null);
    setDirty(false);
    setMsg({ tone: "ok", text: tx.restoredV(rev.version, status === "published" ? tx.publicPageRegenerated : "") });
    const list = await getRevisions(kind, id);
    if (list.ok) setRevs(list.data);
  }

  const statusText =
    saving ? e.saving
    : dirty ? e.unsaved
    : liveDirty ? e.dirtyPublished
    : savedAt ? e.autosaved(hhmm(savedAt))
    : e.unsaved;
  const tree = catTree(categories);
  const viewHref = status === "published" ? (kind === "post" ? `/posts/${slug}` : `/${slug}`) : id ? `/admin/preview/${kind}/${id}` : undefined;

  return (
    <div className="ed-wrap">
      <main>
        <div className="top">
          <span className="crumb">
            {kind === "post" ? t.admin.nav.posts : t.admin.nav.pages} / {id ? tx.edit : tx.new}{id ? ` / #${id}` : ""}
          </span>
          <div className="acts">
            <span className="status">
              <Dot tone={status === "published" ? "on" : status === "scheduled" ? "mid" : "off"} />
              {t.admin.status[status]} · {statusText}
            </span>
            {viewHref ? <a className="btn" href={viewHref} target="_blank" rel="noreferrer">{t.admin.actions.preview}</a> : <Button disabled>{t.admin.actions.preview}</Button>}
            {canPublish ? (
              <Button primary disabled={saving} onClick={() => doSave("publish")}>
                {status === "published" ? t.admin.actions.update : t.admin.actions.publish}
              </Button>
            ) : (
              <Button primary disabled={saving} onClick={() => doSave("save")}>{t.admin.actions.save}</Button>
            )}
          </div>
        </div>
        <div className="ed">
          <textarea
            className="title"
            rows={1}
            value={title}
            placeholder={e.titlePlaceholder}
            aria-label={e.titlePlaceholder}
            onChange={(ev) => {
              setTitle(ev.target.value);
              if (!slugTouched) setSlug(slugify(ev.target.value));
              touch();
            }}
          />
          {msg ? <div className={msg.tone === "err" ? "err" : "ok"} role="status">{msg.text}</div> : null}
          {isHtml ? (
            <>
              <div className="toolbar"><button type="button" className="sw">HTML</button></div>
              <textarea className="textarea code" value={source} onChange={(ev) => { setSource(ev.target.value); touch(); }} spellCheck={false} aria-label={tx.htmlSource} />
              <p className="help">{tx.htmlParsedSanitisedBrowser}</p>
            </>
          ) : (
            <div className="ed-doc">
              <MdxPane
                key={`${format}-${editorKey}`}
                editorRef={editorRef}
                markdown={source}
                mdx={isMdx}
                onChange={(md) => {
                  setSource(md);
                  touch();
                }}
                onPickImage={pickImage}
                onError={(m) => setMsg({ tone: "err", text: tx.contentParseErrorSwitch(m) })}
                onNotice={(m) => setMsg({ tone: "err", text: m })}
              />
            </div>
          )}
        </div>
      </main>

      <div className="side">
        <Panel title={e.publishPanel}>
          <label className="fld"><span>{e.url}</span><input value={slug} onChange={(ev) => { setSlug(ev.target.value); setSlugTouched(true); touch(); }} aria-label={e.url} /></label>
          {kind === "post" ? (
            <label className="fld"><span>{e.schedule}</span><input type="datetime-local" value={publishAt} onChange={(ev) => { setPublishAt(ev.target.value); touch(); }} aria-label={e.schedule} /></label>
          ) : null}
          <label className="fld">
            <span>{e.visibility}</span>
            <select value={visibility} onChange={(ev) => { setVisibility(ev.target.value as typeof visibility); touch(); }}>
              {(["public", "unlisted", "private"] as const).map((v) => <option key={v} value={v}>{t.admin.visibility[v]}</option>)}
            </select>
          </label>
          <label className="fld">
            <span>{tx.format}</span>
            <select value={format} onChange={(ev) => { setFormat(ev.target.value); touch(); }}>
              {kind === "post"
                ? [<option key="mdx" value="mdx">MDX</option>, <option key="md" value="md">Markdown</option>]
                : [<option key="mdx" value="mdx">MDX</option>, <option key="markdown" value="markdown">Markdown</option>, <option key="html" value="html">HTML</option>]}
            </select>
          </label>
          {kind === "post" ? (
            <label className="fld"><span>{tx.comments}</span><input type="checkbox" checked={commentsEnabled} onChange={(ev) => { setCommentsEnabled(ev.target.checked); touch(); }} style={{ flex: "none" }} aria-label={tx.allowComments} /><span className="muted" style={{ fontSize: 13 }}>{commentsEnabled ? tx.open : tx.closed}</span></label>
          ) : null}
          {kind === "page" ? (
            <label className="fld"><span>{tx.navigation}</span><input type="checkbox" checked={showInNav} onChange={(ev) => { setShowInNav(ev.target.checked); touch(); }} style={{ flex: "none" }} /><input type="number" value={navOrder} onChange={(ev) => { setNavOrder(Number(ev.target.value)); touch(); }} aria-label={tx.order} style={{ width: 60 }} /></label>
          ) : null}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <Button small disabled={saving} onClick={() => doSave("save")}>{t.admin.actions.save}</Button>
            {canPublish && status !== "draft" ? <Button small ghost disabled={saving} onClick={() => doSave("unpublish")}>{t.admin.actions.unpublish}</Button> : null}
            {canDelete && id ? (
              <Button
                small
                ghost
                onClick={() => {
                  if (!confirm(tx.moveTrashRestoreDelete)) return;
                  startTransition(async () => {
                    const r = kind === "post" ? await deletePost(id) : await deletePage(id);
                    if (r.ok) window.location.href = `/admin/${kind}s`;
                    else setMsg({ tone: "err", text: r.error });
                  });
                }}
              >
                {t.admin.actions.delete}
              </Button>
            ) : null}
          </div>
        </Panel>

        {kind === "post" ? (
          <Panel title={e.archivePanel}>
            <label className="fld">
              <span>{e.category}</span>
              <select value={categoryId ?? ""} onChange={(ev) => { setCategoryId(ev.target.value ? Number(ev.target.value) : null); touch(); }}>
                <option value="">{e.none}</option>
                {tree.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <div className="tags">
              {tags.map((tg) => (
                <button key={tg} type="button" className="tag" title={tx.remove} onClick={() => { setTags(tags.filter((x) => x !== tg)); touch(); }}>{tg} ×</button>
              ))}
              {tagDraft === null ? (
                <button type="button" className="tag" onClick={() => setTagDraft("")}>{e.addTag}</button>
              ) : (
                <input
                  autoFocus
                  className="input"
                  style={{ width: 120, padding: "3px 6px", fontSize: 12 }}
                  value={tagDraft}
                  placeholder={tx.tagsEnterAdd}
                  onChange={(ev) => setTagDraft(ev.target.value)}
                  onBlur={() => setTagDraft(null)}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" || ev.key === ",") {
                      ev.preventDefault();
                      const v = tagDraft.trim();
                      if (v && !tags.includes(v)) { setTags([...tags, v]); touch(); }
                      setTagDraft("");
                    }
                    if (ev.key === "Escape") setTagDraft(null);
                  }}
                />
              )}
            </div>
          </Panel>
        ) : null}

        <Panel title={e.seoPanel}>
          <ScoreBar score={seo.score} />
          {seo.tips.length ? <ul className="tips">{seo.tips.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ul> : <p className="tips">{tx.looksGoodStructureComplete}</p>}
          <label className="lbl">{e.metaTitle}</label>
          <input className="input" value={seoTitle} placeholder={title} onChange={(ev) => { setSeoTitle(ev.target.value); touch(); }} />
          <label className="lbl">{e.metaDescription}</label>
          <textarea className="textarea" style={{ minHeight: 70 }} value={seoDescription} placeholder={excerpt} onChange={(ev) => { setSeoDescription(ev.target.value); touch(); }} />
          <label className="lbl">{e.excerpt}</label>
          <textarea className="textarea" style={{ minHeight: 60 }} value={excerpt} placeholder={tx.leaveEmptyUseFirst} onChange={(ev) => { setExcerpt(ev.target.value); touch(); }} />
          <label className="lbl">{e.ogImage}</label>
          <div style={{ display: "flex", gap: 6 }}>
            <input className="input" value={ogImage} placeholder={tx.mediaShortCodeUrl} onChange={(ev) => { setOgImage(ev.target.value); touch(); }} />
            <Button small type="button" onClick={async () => { const p = await pickImage(); if (p) { setOgImage(p.shortId); touch(); } }}>{tx.pick}</Button>
          </div>
          {kind === "post" && !ogImage.trim() ? (
            <p className="help">
              {ogAuto ? <>{tx.automaticOgImage}<a href={`/m/${ogAuto}`} target="_blank" rel="noreferrer" className="mono">{ogAuto}</a>{tx.regeneratedWhenSaveAfter}</> : og?.canUpload ? tx.whenEmptySavingPublishing : null}
            </p>
          ) : null}
          {kind === "post" ? (
            <>
              <label className="lbl">{e.cover}</label>
              <div style={{ display: "flex", gap: 6 }}>
                <input className="input" value={cover} placeholder={tx.mediaShortCodeUrl} onChange={(ev) => { setCover(ev.target.value); touch(); }} />
                <Button small type="button" onClick={async () => { const p = await pickImage(); if (p) { setCover(p.shortId); touch(); } }}>{tx.pick}</Button>
              </div>
            </>
          ) : null}
        </Panel>

        {views ? (
          <Panel title={tx.views}>
            <div className="pv-kv mono" data-testid="post-views">
              <div><span>{tx.last30Days}</span><b>{views.d30}</b></div>
              <div><span>{tx.unique30Days}</span><b>{views.u30}</b></div>
              <div><span>{tx.total}</span><b>{views.total}</b></div>
            </div>
            <a className="mono" href="/admin/analytics" style={{ fontSize: 12 }}>{tx.fullAnalytics}</a>
          </Panel>
        ) : null}

        <Panel title={e.versionsPanel} last>
          {revs.length ? (
            revs.slice(0, 12).map((r, i) => (
              <div className="ver" key={r.id}>
                <button type="button" onClick={() => openDiff(r)} title={tx.compareRestore}>
                  v{r.version} · {i === 0 ? e.current : r.note || { manual: tx.manualSave, autosave: tx.autosave, publish: tx.publish, restore: tx.restore }[r.kind] || r.kind}
                </button>
                {i > 0 ? (
                  <button type="button" className="ver-restore" title={tx.oneClickRestoreV(r.version)} aria-label={tx.restoreV(r.version)} onClick={() => { if (confirm(tx.restoreVCurrentContent(r.version))) void doRestore(r); }}>↺</button>
                ) : null}
                <span className="mono">{hhmm(r.createdAt)}</span>
              </div>
            ))
          ) : (
            <p className="help">{tx.revisionsAppearHereAfter}</p>
          )}
          {revs.length > 1 ? <button type="button" className="lnk" style={{ marginTop: 10 }} onClick={() => openDiff(revs[1])}>{t.admin.actions.compare}</button> : null}
        </Panel>
      </div>

      {diff ? (
        <div className="modal-bg" role="dialog" aria-modal onClick={() => setDiff(null)}>
          <div className="modal" onClick={(ev) => ev.stopPropagation()}>
            <div className="mh">
              <b>{tx.vCurrentContent(diff.rev.version)}</b>
              <button className="lnk" onClick={() => setDiff(null)}>{t.admin.actions.close}</button>
            </div>
            <div className="mb diff">
              {diff.parts.map((p, i) =>
                p.value.split("\n").filter((line, j, arr) => j < arr.length - 1 || line).map((line, j) => (
                  <span key={`${i}-${j}`} className={p.added ? "add" : p.removed ? "del" : "same"}>{line || " "}</span>
                )),
              )}
            </div>
            <div className="mf">
              <span className="mono muted" style={{ marginRight: "auto" }}>{tx.vCurrentContent2(diff.rev.version)}</span>
              <Button onClick={() => setDiff(null)}>{t.admin.actions.close}</Button>
              {id ? <Button primary onClick={() => doRestore(diff.rev)}>{t.admin.actions.restore}</Button> : null}
            </div>
          </div>
        </div>
      ) : null}

      {picker ? (
        <MediaPicker
          onClose={(r) => {
            picker(r);
            setPicker(null);
          }}
        />
      ) : null}
    </div>
  );
}
