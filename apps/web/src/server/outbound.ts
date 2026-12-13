import tx from "@locale/server/outbound";
import "server-only";
import type { AppEnv } from "./platform/types";

/**
 * Outbound HTTP for cron jobs (friend-link checks, GitHub sync, Resend).
 * - http(s) only, hard timeout, no cookies.
 * - Private / loopback / link-local targets are refused (SSRF guard for Node/Docker; on
 *   Workers `global_fetch_strictly_public` already enforces it) unless the test-only
 *   INKFRAME_ALLOW_PRIVATE_FETCH=1 is set.
 */
const PRIVATE = /^(localhost|.*\.localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|\[?fe80:|metadata\.google\.internal)/i;

export class OutboundError extends Error {}

export function checkUrl(raw: string, env: AppEnv): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new OutboundError(tx.invalidUrl);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new OutboundError(tx.onlyHttpHttpsAllowed);
  if (env.INKFRAME_ALLOW_PRIVATE_FETCH !== "1" && PRIVATE.test(u.hostname)) throw new OutboundError(tx.internalUrlsNotAllowed);
  return u;
}

export async function outbound(url: string, init: RequestInit & { timeoutMs?: number }, env: AppEnv) {
  const u = checkUrl(url, env);
  const { timeoutMs = 5000, ...rest } = init;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(u.toString(), { ...rest, signal: ctrl.signal, redirect: rest.redirect ?? "follow" });
  } finally {
    clearTimeout(timer);
  }
}
