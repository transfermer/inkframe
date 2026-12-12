"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Cookie-less analytics beacon (Phase 4). One sendBeacon per page view to /api/hit with the path
 * and the referrer. Honors Do Not Track / Global Privacy Control; skips signed-in visitors when the
 * site setting says so (the non-secret `if_g` hint cookie). Sets nothing in the browser.
 */
export function Beacon({ skipSignedIn }: { skipSignedIn: boolean }) {
  const path = usePathname();
  useEffect(() => {
    const n = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (n.doNotTrack === "1" || n.globalPrivacyControl) return;
    if (skipSignedIn && /(?:^|;\s*)if_g=1/.test(document.cookie)) return;
    const body = JSON.stringify({ p: location.pathname, r: document.referrer });
    try {
      if (n.sendBeacon && n.sendBeacon("/api/hit", body)) return;
    } catch {
      /* fall through */
    }
    fetch("/api/hit", { method: "POST", body, keepalive: true, credentials: "omit" }).catch(() => {});
  }, [path, skipSignedIn]);
  return null;
}
