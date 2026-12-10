/** URL slug: keeps CJK characters (readable URLs), lower-cases latin, collapses separators. */
export function slugify(input: string): string {
  return input
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s_/\\]+/g, "-")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 96);
}

export function isValidSlug(s: string) {
  return /^[\p{L}\p{N}][\p{L}\p{N}-]{0,95}$/u.test(s);
}
