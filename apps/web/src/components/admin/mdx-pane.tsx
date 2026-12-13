"use client";

import tx from "@locale/components/admin/mdx-pane";
import "@mdxeditor/editor/style.css";
import {
  MDXEditor,
  type MDXEditorMethods,
  type JsxComponentDescriptor,
  GenericJsxEditor,
  headingsPlugin,
  listsPlugin,
  quotePlugin,
  thematicBreakPlugin,
  linkPlugin,
  linkDialogPlugin,
  imagePlugin,
  tablePlugin,
  codeBlockPlugin,
  codeMirrorPlugin,
  markdownShortcutPlugin,
  diffSourcePlugin,
  jsxPlugin,
  toolbarPlugin,
  usePublisher,
  useCellValue,
  applyBlockType$,
  applyFormat$,
  insertCodeBlock$,
  insertJsx$,
  insertImage$,
  viewMode$,
} from "@mdxeditor/editor";
import { useEffect, useRef, useState, type RefObject } from "react";
import { looksLikeMarkdown, normalizePastedHtml, normalizePastedMarkdown } from "./paste";
import t from "@locale/common";
import { MDX_COMPONENTS } from "@/lib/mdx/registry";

const jsxDescriptors: JsxComponentDescriptor[] = [
  ...Object.entries(MDX_COMPONENTS).map(([name, def]) => ({
    name,
    kind: "flow" as const,
    props: def.props.map((p) => ({ name: p, type: "string" as const })),
    hasChildren: def.hasChildren,
    Editor: GenericJsxEditor,
  })),
  // Unknown components stay editable as generic blocks (they render inert on the site).
  { name: "*", kind: "flow", props: [], hasChildren: true, Editor: GenericJsxEditor },
];

const CODE_LANGS: Record<string, string> = {
  ts: "TypeScript", tsx: "TSX", js: "JavaScript", jsx: "JSX", json: "JSON", bash: "Bash", sh: "Shell", css: "CSS",
  html: "HTML", python: "Python", rust: "Rust", go: "Go", sql: "SQL", yaml: "YAML", toml: "TOML", diff: "Diff",
  md: "Markdown", mdx: "MDX", text: "Text", "": "Text",
};

function Toolbar({ mdx, onPickImage }: { mdx: boolean; onPickImage: () => Promise<{ src: string; alt: string } | null> }) {
  const blockType = usePublisher(applyBlockType$);
  const format = usePublisher(applyFormat$);
  const codeBlock = usePublisher(insertCodeBlock$);
  const jsx = usePublisher(insertJsx$);
  const image = usePublisher(insertImage$);
  const setView = usePublisher(viewMode$);
  const view = useCellValue(viewMode$);
  const [menu, setMenu] = useState(false);
  const e = t.admin.editor;
  return (
    <div className="toolbar" role="toolbar" aria-label={tx.format}>
      <button type="button" onClick={() => blockType("h2")} title={tx.heading2}>H2</button>
      <button type="button" onClick={() => format("bold")} title={tx.bold}>B</button>
      <button type="button" onClick={() => format("italic")} title={tx.italic}><i>I</i></button>
      <button type="button" onClick={() => blockType("quote")} title={tx.quote}>“ ”</button>
      <button type="button" onClick={() => codeBlock({ language: "ts", code: "" })} title={tx.codeBlock}>&lt;/&gt;</button>
      <button
        type="button"
        onClick={async () => {
          const pick = await onPickImage();
          if (pick) image({ src: pick.src, altText: pick.alt, title: pick.alt });
        }}
      >
        {e.image}
      </button>
      {mdx ? (
        <span className="menu">
          <button type="button" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>{e.mdxInsert}</button>
          {menu ? (
            <span className="pop">
              {Object.entries(MDX_COMPONENTS).map(([name, def]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    jsx({
                      kind: "flow",
                      name,
                      props: { ...def.defaults },
                      children: def.hasChildren ? [{ type: "paragraph", children: [{ type: "text", value: tx.content }] }] : [],
                    });
                  }}
                >
                  {def.label}
                </button>
              ))}
            </span>
          ) : null}
        </span>
      ) : null}
      <button type="button" className={view === "rich-text" ? "sw" : undefined} onClick={() => setView("rich-text")}>{e.wysiwyg}</button>
      <button type="button" className={view === "source" ? "sw" : undefined} onClick={() => setView("source")}>{e.markdown}</button>
    </div>
  );
}

type Props = {
  markdown: string;
  mdx: boolean;
  onChange: (md: string) => void;
  onPickImage: () => Promise<{ src: string; alt: string } | null>;
  onError?: (msg: string) => void;
  /** Non-parse notices (e.g. image upload failures); falls back to onError if not given. */
  onNotice?: (msg: string) => void;
  editorRef: RefObject<MDXEditorMethods | null>;
};

/** Pasted / dropped image files → browser-compress → media library → /m/<id> (same path as the picker). */
async function uploadPastedImage(file: File): Promise<string> {
  const [{ processImage, toUploadForm }, { uploadMedia }] = await Promise.all([import("@/lib/client/image"), import("@/server/actions/media")]);
  const img = await processImage(file);
  const r = await uploadMedia(toUploadForm(file, img));
  if (!r.ok) throw new Error(r.error);
  return `/m/${r.data.shortId}?w=1280`;
}

const SKIP = "__inkframePaste";

export default function MdxPane({ markdown, mdx, onChange, onPickImage, onError, onNotice, editorRef }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const notify = onNotice ?? onError;

  // Capture-phase paste hook: runs before Lexical's own listener on the contenteditable.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onPaste = (ev: ClipboardEvent) => {
      if ((ev as unknown as Record<string, boolean>)[SKIP]) return;
      const target = ev.target as HTMLElement | null;
      // Only the rich-text surface; source mode and code blocks are CodeMirror and paste verbatim.
      if (!target?.closest?.(".mdxeditor-rich-text-editor [contenteditable=true]") || target.closest(".cm-editor")) return;
      const dt = ev.clipboardData;
      if (!dt) return;
      const html = dt.getData("text/html");
      const text = dt.getData("text/plain");
      if (!html && text && looksLikeMarkdown(text)) {
        ev.preventDefault();
        ev.stopPropagation();
        try {
          editorRef.current?.insertMarkdown(normalizePastedMarkdown(text));
          return;
        } catch {
          // fall through to a plain-text paste below
        }
        const nd = new DataTransfer();
        nd.setData("text/plain", text);
        redispatch(target, nd);
        return;
      }
      if (html) {
        const clean = normalizePastedHtml(html, CODE_LANGS);
        if (clean === null) return;
        ev.preventDefault();
        ev.stopPropagation();
        const nd = new DataTransfer();
        nd.setData("text/html", clean);
        if (text) nd.setData("text/plain", text);
        redispatch(target, nd);
      }
    };
    el.addEventListener("paste", onPaste, true);
    return () => el.removeEventListener("paste", onPaste, true);
  }, [editorRef]);

  return (
    <div ref={wrap}>
    <MDXEditor
      ref={editorRef}
      markdown={markdown}
      onChange={(md, initial) => {
        if (!initial) onChange(md);
      }}
      onError={(e) => onError?.(e.error)}
      className="if-mdx"
      contentEditableClassName="prose"
      plugins={[
        toolbarPlugin({ toolbarClassName: "if-tb", toolbarContents: () => <Toolbar mdx={mdx} onPickImage={onPickImage} /> }),
        headingsPlugin({ allowedHeadingLevels: [2, 3, 4] }),
        listsPlugin(),
        quotePlugin(),
        thematicBreakPlugin(),
        linkPlugin(),
        linkDialogPlugin(),
        imagePlugin({
          imageUploadHandler: (file) =>
            uploadPastedImage(file).catch((e: unknown) => {
              const m = e instanceof Error ? e.message : tx.uploadFailed;
              notify?.(tx.imageUploadFailed(m));
              throw e;
            }),
        }),
        tablePlugin(),
        codeBlockPlugin({ defaultCodeBlockLanguage: "ts" }),
        codeMirrorPlugin({ codeBlockLanguages: CODE_LANGS }),
        ...(mdx ? [jsxPlugin({ jsxComponentDescriptors: jsxDescriptors })] : []),
        diffSourcePlugin({ viewMode: "rich-text" }),
        markdownShortcutPlugin(),
      ]}
    />
    </div>
  );
}

function redispatch(target: HTMLElement, data: DataTransfer) {
  const ev = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
  (ev as unknown as Record<string, boolean>)[SKIP] = true;
  target.dispatchEvent(ev);
}
