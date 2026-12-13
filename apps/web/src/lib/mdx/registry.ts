/** Whitelisted MDX components. Anything else in MDX source is rendered inert. */
import tx from "@locale/lib/mdx/registry";
export type MdxComponentDef = {
  /** hast tag name the component compiles to (sanitizer + renderer key) */
  tag: string;
  props: readonly string[];
  hasChildren: boolean;
  /** snippet inserted by the editor's "MDX 元件 +" menu */
  label: string;
  defaults: Record<string, string>;
};

export const MDX_COMPONENTS = {
  Note: { tag: "mdx-note", props: ["title", "type"], hasChildren: true, label: tx.note, defaults: {} },
  Callout: { tag: "mdx-callout", props: ["title", "type"], hasChildren: true, label: tx.callout, defaults: { title: tx.tip } },
  Figure: { tag: "mdx-figure", props: ["src", "alt", "caption"], hasChildren: false, label: tx.figure, defaults: { src: "", alt: "", caption: "" } },
  GitHubRepo: { tag: "mdx-github-repo", props: ["repo", "description", "language", "stars"], hasChildren: false, label: tx.githubrepoCard, defaults: { repo: "owner/name" } },
} as const satisfies Record<string, MdxComponentDef>;

export type MdxComponentName = keyof typeof MDX_COMPONENTS;
export const MDX_TAGS: string[] = Object.values(MDX_COMPONENTS).map((c) => c.tag);
