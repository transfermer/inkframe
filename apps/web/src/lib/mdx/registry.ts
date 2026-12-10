/** Whitelisted MDX components. Anything else in MDX source is rendered inert. */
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
  Note: { tag: "mdx-note", props: ["title", "type"], hasChildren: true, label: "Note 註記", defaults: {} },
  Callout: { tag: "mdx-callout", props: ["title", "type"], hasChildren: true, label: "Callout 提示框", defaults: { title: "提示" } },
  Figure: { tag: "mdx-figure", props: ["src", "alt", "caption"], hasChildren: false, label: "Figure 圖說", defaults: { src: "", alt: "", caption: "" } },
  GitHubRepo: { tag: "mdx-github-repo", props: ["repo", "description", "language", "stars"], hasChildren: false, label: "GitHubRepo 專案卡", defaults: { repo: "owner/name" } },
} as const satisfies Record<string, MdxComponentDef>;

export type MdxComponentName = keyof typeof MDX_COMPONENTS;
export const MDX_TAGS: string[] = Object.values(MDX_COMPONENTS).map((c) => c.tag);
