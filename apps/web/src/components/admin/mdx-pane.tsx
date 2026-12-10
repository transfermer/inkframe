"use client";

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
import { useState, type RefObject } from "react";
import { t } from "@/i18n/zh-Hant";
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
    <div className="toolbar" role="toolbar" aria-label="格式">
      <button type="button" onClick={() => blockType("h2")} title="標題 2">H2</button>
      <button type="button" onClick={() => format("bold")} title="粗體">B</button>
      <button type="button" onClick={() => format("italic")} title="斜體"><i>I</i></button>
      <button type="button" onClick={() => blockType("quote")} title="引用">“ ”</button>
      <button type="button" onClick={() => codeBlock({ language: "ts", code: "" })} title="程式碼區塊">&lt;/&gt;</button>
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
                      children: def.hasChildren ? [{ type: "paragraph", children: [{ type: "text", value: "內容" }] }] : [],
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
  editorRef: RefObject<MDXEditorMethods | null>;
};

export default function MdxPane({ markdown, mdx, onChange, onPickImage, onError, editorRef }: Props) {
  return (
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
        imagePlugin(),
        tablePlugin(),
        codeBlockPlugin({ defaultCodeBlockLanguage: "ts" }),
        codeMirrorPlugin({ codeBlockLanguages: CODE_LANGS }),
        ...(mdx ? [jsxPlugin({ jsxComponentDescriptors: jsxDescriptors })] : []),
        diffSourcePlugin({ viewMode: "rich-text" }),
        markdownShortcutPlugin(),
      ]}
    />
  );
}
