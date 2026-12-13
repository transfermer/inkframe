/** Locales INKFRAME ships. One is chosen per install at BUILD time (INKFRAME_LOCALE). */
export const LOCALES = ["en", "zh-Hant"] as const;
export type Locale = (typeof LOCALES)[number];
