/**
 * Isomorphic content compiler: Markdown / MDX / HTML → sanitized HAST JSON.
 * Runs in the BROWSER (editor, on save) and in Node (seed script). Never on the
 * Worker request path, so the 10 ms CPU budget is spent only on a cheap re-sanitize.
 * No eval / new Function: MDX JSX is mapped to whitelisted hast elements.
 */
import tx from "@locale/lib/mdx/compile";
import type { Element, ElementContent, Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import { sanitize } from "hast-util-sanitize";
import { toString } from "hast-util-to-string";
import rehypeParse from "rehype-parse";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { SKIP, visit } from "unist-util-visit";
import { MDX_COMPONENTS } from "./registry";
import { contentSchema } from "./sanitize-schema";

export type SourceType = "md" | "mdx" | "markdown" | "html";

export type Compiled = {
  hast: HastRoot;
  excerpt: string;
  readingMinutes: number;
  headings: { depth: number; text: string; id: string }[];
  hasImage: boolean;
  imagesMissingAlt: number;
  textLength: number;
};

type MdxJsxNode = {
  type: "mdxJsxFlowElement" | "mdxJsxTextElement";
  name: string | null;
  attributes: Array<{ type: string; name?: string; value?: unknown }>;
  children: unknown[];
  data?: Record<string, unknown>;
};

/** remark plugin: map MDX JSX to whitelisted hast tags, drop ESM/expressions. */
function remarkMdxWhitelist() {
  return (tree: MdastRoot) => {
    visit(tree, (node, index, parent) => {
      const t = (node as { type: string }).type;
      if ((t === "mdxjsEsm" || t === "mdxFlowExpression" || t === "mdxTextExpression") && parent && index != null) {
        (parent as { children: unknown[] }).children.splice(index, 1);
        return [SKIP, index];
      }
      if (t === "mdxJsxFlowElement" || t === "mdxJsxTextElement") {
        const n = node as unknown as MdxJsxNode;
        const def = n.name ? (MDX_COMPONENTS as Record<string, (typeof MDX_COMPONENTS)[keyof typeof MDX_COMPONENTS]>)[n.name] : undefined;
        const props: Record<string, string | boolean> = {};
        if (def) {
          for (const a of n.attributes) {
            if (a.type !== "mdxJsxAttribute" || !a.name || !(def.props as readonly string[]).includes(a.name)) continue;
            if (a.value == null) props[a.name] = true;
            else if (typeof a.value === "string") props[a.name] = a.value;
          }
        }
        n.data = {
          ...(n.data ?? {}),
          hName: def ? def.tag : t === "mdxJsxFlowElement" ? "div" : "span",
          hProperties: def ? props : { className: ["mdx-unknown"], dataComponent: n.name ?? "fragment" },
        };
      }
    });
  };
}

// ── Code highlighting (shiki, JS regex engine — no WASM) ─────────────────────
type Highlighter = Awaited<ReturnType<typeof import("shiki/core").createHighlighterCore>>;
let hlPromise: Promise<Highlighter> | null = null;

function getHighlighter() {
  if (!hlPromise) {
    hlPromise = (async () => {
      const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
        import("shiki/core"),
        import("shiki/engine/javascript"),
      ]);
      return createHighlighterCore({
        themes: [import("shiki/themes/github-dark-default.mjs")],
        langs: [
          import("shiki/langs/typescript.mjs"), import("shiki/langs/tsx.mjs"), import("shiki/langs/javascript.mjs"),
          import("shiki/langs/jsx.mjs"), import("shiki/langs/json.mjs"), import("shiki/langs/shellscript.mjs"),
          import("shiki/langs/css.mjs"), import("shiki/langs/html.mjs"), import("shiki/langs/python.mjs"),
          import("shiki/langs/rust.mjs"), import("shiki/langs/go.mjs"), import("shiki/langs/sql.mjs"),
          import("shiki/langs/yaml.mjs"), import("shiki/langs/toml.mjs"), import("shiki/langs/diff.mjs"),
          import("shiki/langs/markdown.mjs"), import("shiki/langs/mdx.mjs"),
        ],
        engine: createJavaScriptRegexEngine(),
      });
    })();
  }
  return hlPromise;
}

function rehypeCodeBlocks() {
  return async (tree: HastRoot) => {
    const jobs: Array<{ parent: { children: ElementContent[] }; index: number; pre: Element }> = [];
    visit(tree, "element", (node: Element, index, parent) => {
      if (node.tagName !== "pre" || !parent || index == null) return;
      const code = node.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
      if (!code) return;
      jobs.push({ parent: parent as { children: ElementContent[] }, index, pre: node });
      return SKIP;
    });
    if (!jobs.length) return;
    let hl: Highlighter | null = null;
    try {
      hl = await getHighlighter();
    } catch {
      hl = null;
    }
    for (const { parent, index, pre } of jobs) {
      const code = pre.children.find((c): c is Element => c.type === "element" && c.tagName === "code")!;
      const cls = (code.properties?.className as string[] | undefined) ?? [];
      const lang = (cls.find((c) => String(c).startsWith("language-")) ?? "").replace("language-", "") || "text";
      const meta = String((code.data as { meta?: string } | undefined)?.meta ?? "");
      const title = /title=["']([^"']+)["']/.exec(meta)?.[1];
      const text = toString(code).replace(/\n$/, "");
      let out: Element = pre;
      if (hl) {
        try {
          const resolved = hl.getLoadedLanguages().includes(lang) ? lang : "text";
          const root = hl.codeToHast(text, { lang: resolved, theme: "github-dark-default" }) as HastRoot;
          const p = root.children.find((c): c is Element => c.type === "element" && c.tagName === "pre");
          if (p) out = p;
        } catch {
          /* keep plain */
        }
      }
      parent.children[index] = {
        type: "element",
        tagName: "div",
        properties: { className: ["code-block"], dataLang: lang },
        children: [
          {
            type: "element", tagName: "div", properties: { className: ["h"] },
            children: [
              { type: "element", tagName: "span", properties: {}, children: [{ type: "text", value: title ? `${lang} · ${title}` : lang }] },
              { type: "element", tagName: "span", properties: {}, children: [{ type: "text", value: tx.lines(text.split("\n").length) }] },
            ],
          },
          out,
        ],
      };
    }
  };
}

function rehypeImages() {
  return (tree: HastRoot) => {
    visit(tree, "element", (node: Element) => {
      if (node.tagName === "img") {
        node.properties = { ...node.properties, loading: "lazy", decoding: "async" };
      }
      if (node.tagName === "a" && typeof node.properties?.href === "string" && /^https?:/.test(node.properties.href)) {
        node.properties.rel = ["noopener", "noreferrer"];
      }
    });
  };
}

function stripPositions(tree: HastRoot) {
  visit(tree, (node) => {
    delete (node as { position?: unknown }).position;
    const d = (node as { data?: Record<string, unknown> }).data;
    if (d) delete (node as { data?: unknown }).data;
  });
  return tree;
}

export function sanitizeHast(tree: HastRoot): HastRoot {
  return sanitize(tree, contentSchema) as HastRoot;
}

export function countReadingMinutes(text: string) {
  const cjk = (text.match(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length;
  const words = (text.replace(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g, " ").match(/[A-Za-z0-9_]+/g) ?? []).length;
  return Math.max(1, Math.round(cjk / 400 + words / 200));
}

export async function compileContent(source: string, type: SourceType): Promise<Compiled> {
  let tree: HastRoot;
  if (type === "html") {
    tree = unified().use(rehypeParse, { fragment: true }).parse(source) as HastRoot;
  } else {
    const proc = unified().use(remarkParse).use(remarkGfm);
    if (type === "mdx") proc.use(remarkMdx).use(remarkMdxWhitelist);
    const mdast = proc.parse(source);
    const ran = await proc.run(mdast);
    tree = (await unified().use(remarkRehype).run(ran as MdastRoot)) as HastRoot;
  }
  tree = (await unified().use(rehypeSlug).use(rehypeCodeBlocks).use(rehypeImages).run(tree)) as HastRoot;
  tree = stripPositions(sanitizeHast(tree));

  const headings: Compiled["headings"] = [];
  let excerpt = "";
  let hasImage = false;
  let imagesMissingAlt = 0;
  visit(tree, "element", (el: Element) => {
    if (/^h[2-4]$/.test(el.tagName)) headings.push({ depth: Number(el.tagName[1]), text: toString(el), id: String(el.properties?.id ?? "") });
    if (!excerpt && el.tagName === "p") excerpt = toString(el).trim().slice(0, 160);
    if (el.tagName === "img" || el.tagName === "mdx-figure") {
      hasImage = true;
      if (!el.properties?.alt) imagesMissingAlt++;
    }
  });
  const text = toString(tree);
  return { hast: tree, excerpt, readingMinutes: countReadingMinutes(text), headings, hasImage, imagesMissingAlt, textLength: text.length };
}
