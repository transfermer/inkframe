import "server-only";
import { revalidatePath } from "next/cache";

/**
 * On-demand regeneration, the ONLY way public pages change.
 * revalidatePath("/", "layout") marks every public route (home, archives, feeds,
 * posts) stale in the OpenNext D1 tag cache; each re-renders once on its next hit.
 * Specific paths are added so precise invalidation still happens if the layout tag
 * semantics change.
 */
export function revalidateContent(paths: string[] = []) {
  revalidatePath("/", "layout");
  for (const p of new Set(paths)) {
    try {
      revalidatePath(p);
    } catch {
      /* ignore invalid paths */
    }
  }
}

export const FEED_PATHS = ["/feed/rss", "/feed/atom", "/feed/json", "/feed/sitemap", "/page/1"];
