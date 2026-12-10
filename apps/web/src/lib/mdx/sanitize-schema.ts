import { defaultSchema, type Schema } from "hast-util-sanitize";
import { MDX_COMPONENTS } from "./registry";

const STYLE_RE = /^(?:\s*(?:color|background-color|font-style|font-weight|text-decoration|--shiki-[\w-]+)\s*:\s*[#\w(),.\s%-]+;?)*\s*$/;

const componentAttributes: Record<string, string[]> = {};
for (const def of Object.values(MDX_COMPONENTS)) componentAttributes[def.tag] = [...def.props];

/** Shared sanitizer schema — used in the browser at save time AND again on the
 *  server before the HAST is stored (never trust the client). */
export const contentSchema: Schema = {
  ...defaultSchema,
  clobberPrefix: "",
  clobber: [],
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "figure", "figcaption", "span", "div", "mark", "small", "abbr", "u",
    ...Object.keys(componentAttributes),
  ],
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] ?? []), "className", "id", "dataComponent"],
    a: [...(defaultSchema.attributes?.a ?? []), "target", "rel"],
    img: [...(defaultSchema.attributes?.img ?? []), "loading", "decoding", "width", "height", "srcSet", "sizes"],
    code: [...(defaultSchema.attributes?.code ?? []), "className"],
    pre: ["className", "tabIndex", ["style", STYLE_RE]],
    span: ["className", ["style", STYLE_RE]],
    div: ["className", "dataLang"],
    ...componentAttributes,
  },
  protocols: {
    ...defaultSchema.protocols,
    src: ["http", "https"],
  },
  strip: ["script", "style", "iframe", "object", "embed"],
};
