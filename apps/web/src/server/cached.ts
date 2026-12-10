import "server-only";
import { cache } from "react";
import { getSettings } from "./settings";
import { getNavPages, getPublicPage, getPublicPost } from "./queries";

/** Per-render dedupe (generateMetadata + page share one DB read). */
export const getSettingsCached = cache(getSettings);
export const getNavPagesCached = cache(getNavPages);
export const getPublicPostCached = cache(getPublicPost);
export const getPublicPageCached = cache(getPublicPage);

export async function siteBaseUrl() {
  const s = await getSettingsCached();
  const { getEnv } = await import("./db");
  const env = await getEnv();
  return (s.site.url || env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}
