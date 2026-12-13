/**
 * Build-time locale (INKFRAME_LOCALE = "en" | "zh-Hant", default "en"), inlined by next.config `env`.
 * UI strings come from `@locale/<namespace>`, which next.config aliases to ./en or ./zh-Hant so only
 * the chosen dictionary is bundled. These constants cover the non-string locale bits.
 */
import type { Locale } from "./types";

export const LOCALE: Locale = process.env.INKFRAME_LOCALE === "zh-Hant" ? "zh-Hant" : "en";
/** BCP 47 tag for <html lang>, JSON-LD inLanguage, RSS/JSON Feed language and Intl formatters. */
export const LANG_TAG = LOCALE;
/** Open Graph og:locale. */
export const OG_LOCALE = LOCALE === "zh-Hant" ? "zh_TW" : "en_US";
