/**
 * Embed whitelist. Every iframe src the site can render comes out of this function, and each
 * host here is listed in the CSP frame-src (next.config.ts). Anything else → null (rejected).
 */
export const EMBED_HOSTS = ["YouTube", "Vimeo", "CodePen", "Spotify", "Figma"] as const;

export function embedSrc(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  const yt = /^[A-Za-z0-9_-]{11}$/;
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const id = parts[0] === "watch" ? u.searchParams.get("v") : parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live" ? parts[1] : null;
    if (id && yt.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
    return null;
  }
  if (host === "youtu.be") return parts[0] && yt.test(parts[0]) ? `https://www.youtube-nocookie.com/embed/${parts[0]}` : null;
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = parts.find((p) => /^\d{4,12}$/.test(p));
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  if (host === "codepen.io") {
    // /user/pen/ID or /user/embed/ID
    if (parts.length >= 3 && /^[A-Za-z0-9_-]{1,60}$/.test(parts[0]) && (parts[1] === "pen" || parts[1] === "embed") && /^[A-Za-z0-9]{3,20}$/.test(parts[2]))
      return `https://codepen.io/${parts[0]}/embed/${parts[2]}?default-tab=result`;
    return null;
  }
  if (host === "open.spotify.com") {
    const p = parts[0] === "embed" ? parts.slice(1) : parts;
    if (p.length >= 2 && ["track", "album", "playlist", "episode", "show", "artist"].includes(p[0]) && /^[A-Za-z0-9]{10,40}$/.test(p[1]))
      return `https://open.spotify.com/embed/${p[0]}/${p[1]}`;
    return null;
  }
  if (host === "figma.com" && ["file", "design", "proto", "board"].includes(parts[0] ?? "") && /^[A-Za-z0-9]{10,40}$/.test(parts[1] ?? "")) {
    return `https://www.figma.com/embed?embed_host=inkframe&url=${encodeURIComponent(`https://www.figma.com/${parts.slice(0, 3).join("/")}`)}`;
  }
  return null;
}

/** Links / image sources a block may point at: http(s), site-relative, mailto (links only). */
export function safeHref(v: string, allowMailto = true) {
  const s = v.trim();
  if (!s) return "";
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  if (/^https?:\/\/[^\s<>"]+$/i.test(s)) return s;
  if (allowMailto && /^mailto:[^\s<>"]+$/i.test(s)) return s;
  return null;
}
