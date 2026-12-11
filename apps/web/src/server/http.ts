import "server-only";
import { NextResponse } from "next/server";

export const NO_STORE = { "Cache-Control": "private, no-store" };

export function json(data: unknown, status = 200, extra?: Record<string, string>) {
  return NextResponse.json(data, { status, headers: { ...NO_STORE, ...extra } });
}

/** Same-origin check for JSON POSTs from our own pages (CSRF). */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

export async function readJson<T>(req: Request, max = 20_000): Promise<T | null> {
  const text = await req.text();
  if (text.length > max) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
