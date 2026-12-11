"use client";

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
    <div className="srch-bg" role="dialog" aria-modal aria-label="搜尋" onClick={onClose}>
      <div className="srch-dlg" onClick={(e) => e.stopPropagation()}>
        <SearchPanel compact onNavigate={onClose} />
        <div className="srch-f mono muted">
          <a href="/search" onClick={onClose}>完整搜尋頁 →</a>
          <span>索引在瀏覽器內查詢</span>
        </div>
      </div>
    </div>
  );
}
