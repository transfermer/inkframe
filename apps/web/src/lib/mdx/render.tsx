import type { Root } from "hast";
import { toJsxRuntime, type Components } from "hast-util-to-jsx-runtime";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { mdxComponents } from "@/components/mdx";

/** Render stored (already sanitized) HAST. Cheap: a tree walk, no parsing, no eval. */
export function RenderHast({ hast }: { hast: string | null }) {
  if (!hast) return null;
  let tree: Root;
  try {
    tree = JSON.parse(hast) as Root;
  } catch {
    return null;
  }
  return toJsxRuntime(tree, {
    Fragment,
    jsx,
    jsxs,
    components: mdxComponents as unknown as Partial<Components>,
    ignoreInvalidStyle: true,
  });
}
