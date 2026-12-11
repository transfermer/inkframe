import "server-only";
import { can, type Role } from "@/lib/rbac";
import { siteBaseUrl } from "./cached";
import { getSettings } from "./settings";

/** What the editor needs to draw the OG card in the browser. */
export async function ogContext(role: Role) {
  const [s, base] = await Promise.all([getSettings(), siteBaseUrl()]);
  let host = base;
  try {
    host = new URL(base).host;
  } catch {
    /* keep */
  }
  return { site: s.site.title || "INKFRAME", host, canUpload: can(role, "media.upload") };
}
