/**
 * Paste normalisation for the MDXEditor rich-text pane.
 * Body headings are limited to h2–h4 (the post title is the page's h1), so pasted
 * h1 → h2 and h5/h6 → h4. Also strips chat-UI code headers and keeps the code language.
 */

const LANG_ALIAS: Record<string, string> = {
  javascript: "js", typescript: "ts", shell: "sh", zsh: "sh", console: "bash", plaintext: "text", plain: "text",
  txt: "text", py: "python", yml: "yaml", markdown: "md", golang: "go", rs: "rust",
};

export function normalizeCodeLang(raw: string | null | undefined, known: Record<string, string>): string {
  const l = (raw ?? "").toLowerCase().trim();
  const v = LANG_ALIAS[l] ?? l;
  return v in known ? v : "text";
}

function retag(doc: Document, el: Element, tag: string) {
  const n = doc.createElement(tag);
  for (const a of Array.from(el.attributes)) n.setAttribute(a.name, a.value);
  while (el.firstChild) n.appendChild(el.firstChild);
  el.replaceWith(n);
}

/** Returns the rewritten HTML, or null when nothing needed changing. */
export function normalizePastedHtml(html: string, known: Record<string, string>): string | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  let changed = false;
  doc.querySelectorAll("h1").forEach((h) => { retag(doc, h, "h2"); changed = true; });
  doc.querySelectorAll("h5, h6").forEach((h) => { retag(doc, h, "h4"); changed = true; });
  doc.querySelectorAll("pre").forEach((pre) => {
    // ChatGPT / Claude style: <pre><div class="code-header">javascript</div><code class="language-js">…
    Array.from(pre.children).forEach((c) => {
      if (c.tagName !== "CODE" && !c.querySelector("code")) { c.remove(); changed = true; }
    });
    const code = pre.querySelector("code");
    const m = (code?.className ?? "").match(/(?:^|\s)(?:language|lang)-([\w+#-]+)/);
    if (m) {
      const lang = normalizeCodeLang(m[1], known);
      if (pre.getAttribute("data-language") !== lang) { pre.setAttribute("data-language", lang); changed = true; }
    }
  });
  return changed ? doc.body.innerHTML : null;
}

const MD_HINT = /^(#{1,6}\s+\S|\s{0,3}[-*+]\s+\S|\s{0,3}\d+[.)]\s+\S|>\s?\S|```|~~~|\|.+\|\s*$|-{3,}\s*$)/m;
const MD_INLINE = /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)|!\[[^\]\n]*\]\([^)\s]+\)|`[^`\n]+`/;

/** Plain text that is clearly Markdown source (2+ markers, or a block marker on 2+ lines). */
export function looksLikeMarkdown(text: string): boolean {
  if (!text || text.length > 200_000) return false;
  const blocks = text.split("\n").filter((l) => MD_HINT.test(l)).length;
  return blocks >= 2 || (blocks >= 1 && MD_INLINE.test(text)) || (MD_INLINE.test(text) && text.includes("\n"));
}

/** Same heading policy for pasted Markdown (outside fenced code). */
export function normalizePastedMarkdown(md: string): string {
  let fence = false;
  return md
    .split("\n")
    .map((line) => {
      if (/^\s{0,3}(```|~~~)/.test(line)) fence = !fence;
      if (fence) return line;
      if (/^#\s/.test(line)) return "#" + line;
      if (/^#{5,6}\s/.test(line)) return line.replace(/^#{5,6}/, "####");
      return line;
    })
    .join("\n");
}
