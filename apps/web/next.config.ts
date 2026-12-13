import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import path from "node:path";
import { readdirSync, readFileSync } from "node:fs";

/**
 * INKFRAME_TARGET selects the platform adapter at build time:
 *   cloudflare (default) → D1 / KV / Cache API via @opennextjs/cloudflare
 *   node                 → better-sqlite3 + local disk (Docker / `next start`)
 * The alias keeps Node-only modules (better-sqlite3, fs) out of the Worker bundle.
 */
const target = process.env.INKFRAME_TARGET === "node" ? "node" : "cloudflare";
const platformFile = `./src/server/platform/${target}.ts`;
/**
 * INKFRAME_LOCALE picks the UI language of this install at BUILD time: "en" (default) or "zh-Hant".
 * `@locale/<namespace>` is aliased to src/i18n/<locale>/<namespace>.ts, so only the chosen
 * dictionary is bundled (no runtime switching, no per-request work). Changing it needs a rebuild.
 */
const rawLocale = (process.env.INKFRAME_LOCALE ?? "").trim();
if (rawLocale && rawLocale !== "en" && rawLocale !== "zh-Hant") throw new Error(`INKFRAME_LOCALE must be "en" or "zh-Hant" (got "${rawLocale}")`);
const locale = rawLocale === "zh-Hant" ? "zh-Hant" : "en";
const localeDir = path.join(import.meta.dirname, "src/i18n", locale);
/** One dictionary module per source file (src/i18n/<locale>/<path of the file>.ts) + "common". */
const localeAlias = Object.fromEntries(
  (readdirSync(localeDir, { recursive: true }) as string[])
    .map((f) => f.split(path.sep).join("/"))
    .filter((f) => f.endsWith(".ts") && f !== "index.ts")
    .map((f) => [`@locale/${f.slice(0, -3)}`, `./src/i18n/${locale}/${f}`]),
);
/** Phase 4 (系統診斷): version info baked in at build time. Set INKFRAME_COMMIT=$(git rev-parse --short HEAD) when building. */
const appVersion = (JSON.parse(readFileSync(path.join(import.meta.dirname, "package.json"), "utf8")) as { version?: string }).version ?? "0.0.0";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://codepen.io https://open.spotify.com https://embed.figma.com https://www.figma.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://github.com",
      "object-src 'none'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: target === "node" ? "standalone" : undefined,
  outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
  transpilePackages: ["@inkframe/ui"],
  serverExternalPackages: target === "node" ? ["better-sqlite3"] : [],
  env: {
    INKFRAME_TARGET: target,
    INKFRAME_LOCALE: locale,
    INKFRAME_VERSION: appVersion,
    INKFRAME_COMMIT: (process.env.INKFRAME_COMMIT || process.env.GITHUB_SHA || "").slice(0, 12) || "unknown",
    INKFRAME_BUILT_AT: new Date().toISOString(),
  },
  images: { unoptimized: true },
  turbopack: {
    root: path.join(import.meta.dirname, "../../"),
    resolveAlias: { "@platform": platformFile, ...localeAlias },
  },
  webpack(config) {
    config.resolve.alias = { ...(config.resolve.alias ?? {}), "@platform": path.resolve(import.meta.dirname, platformFile), "@locale": localeDir };
    return config;
  },
  experimental: {
    // Media variants are compressed in the browser first; keep a sane ceiling.
    serverActions: { bodySizeLimit: "8mb" },
  },
  async rewrites() {
    return {
      beforeFiles: [
        // Public routes that read the DB are dynamic-param routes with empty
        // generateStaticParams: rendered on first request, cached (ISR) until a
        // Server Action revalidates them. Nothing touches the DB at build time.
        { source: "/", destination: "/page/1" },
        { source: "/rss.xml", destination: "/feed/rss" },
        { source: "/atom.xml", destination: "/feed/atom" },
        { source: "/feed.json", destination: "/feed/json" },
        { source: "/sitemap.xml", destination: "/feed/sitemap" },
        { source: "/robots.txt", destination: "/feed/robots" },
        // Phase 3 sections: same "dynamic param + ISR" pattern (nothing hits the DB at build time).
        { source: "/links", destination: "/links/index" },
        { source: "/works", destination: "/works/index" },
        { source: "/photos", destination: "/photos/index" },
        { source: "/search", destination: "/search/index" },
        { source: "/subscribe", destination: "/subscribe/index" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
};

export default nextConfig;

if (target === "cloudflare" && process.env.NODE_ENV === "development") {
  // Exposes local D1/KV bindings to `next dev` through getCloudflareContext().
  initOpenNextCloudflareForDev();
}
