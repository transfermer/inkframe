"use client";

import tx from "@locale/components/search/page-client";
import { useSyncExternalStore } from "react";
import { SearchPanel } from "./panel";

const noop = () => () => {};

/** Reads ?q= on the client only (the page itself is a static, cached shell). */
export function SearchPageClient() {
  const q = useSyncExternalStore(noop, () => new URLSearchParams(window.location.search).get("q") ?? "", () => null);
  if (q === null) return <div className="srch"><div className="srch-in"><span className="mono muted">{tx.loading}</span></div></div>;
  return <SearchPanel initialQuery={q} />;
}
