"use client";

import tx from "@locale/components/search/launcher";
import { useEffect, useState, type ComponentType } from "react";

type DialogProps = { onClose: () => void };

/** Header search button + global ⌘K / Ctrl+K. The dialog chunk loads on first use. */
export function SearchLauncher({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  const [Dialog, setDialog] = useState<ComponentType<DialogProps> | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "/" && !/^(input|textarea|select)$/i.test((e.target as HTMLElement)?.tagName ?? "") && !(e.target as HTMLElement)?.isContentEditable) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open && !Dialog) import("./dialog").then((m) => setDialog(() => m.SearchDialog));
  }, [open, Dialog]);

  return (
    <>
      <button type="button" className="search" onClick={() => setOpen(true)} aria-label={tx.searchK} data-testid="search-open">
        <span>{label}</span>
        <span className="mono">⌘K</span>
      </button>
      {open && Dialog ? <Dialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}
