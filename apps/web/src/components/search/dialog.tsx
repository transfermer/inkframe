"use client";

import tx from "@locale/components/search/dialog";
import { useEffect } from "react";
import { SearchPanel } from "./panel";

export function SearchDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="srch-bg" role="dialog" aria-modal aria-label={tx.search} onClick={onClose}>
      <div className="srch-dlg" onClick={(e) => e.stopPropagation()}>
        <SearchPanel compact onNavigate={onClose} />
        <div className="srch-f mono muted">
          <a href="/search" onClick={onClose}>{tx.fullSearchPage}</a>
          <span>{tx.indexQueriedBrowser}</span>
        </div>
      </div>
    </div>
  );
}
