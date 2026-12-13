"use client";

import tx from "@locale/components/admin/media-picker";
import { Button } from "@inkframe/ui";
import { useEffect, useRef, useState } from "react";
import { listMediaForPicker } from "@/server/actions/media";
import { useUpload } from "./use-upload";

export type PickResult = { src: string; alt: string; shortId: string };
type Item = { id: number; shortId: string; alt: string | null; title: string | null };

export function MediaPicker({ onClose }: { onClose: (r: PickResult | null) => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { upload, busy, error } = useUpload((m) => setItems((prev) => [{ id: m.id, shortId: m.shortId, alt: m.alt, title: m.title }, ...(prev ?? [])]));
  useEffect(() => {
    listMediaForPicker().then((r) => (r.ok ? setItems(r.data) : setErr(r.error)));
  }, []);
  const pick = (m: Item) => onClose({ src: `/m/${m.shortId}?w=1280`, alt: m.alt ?? "", shortId: m.shortId });
  return (
    <div className="modal-bg" role="dialog" aria-modal onClick={() => onClose(null)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="mh">
          <b>{tx.chooseImage}</b>
          <button className="lnk" onClick={() => onClose(null)}>{tx.close}</button>
        </div>
        <div className="mb">
          <div className="drop" onClick={() => input.current?.click()}>
            {busy ?? tx.clickUploadNewImage}
            <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} />
          </div>
          {error || err ? <div className="err">{error || err}</div> : null}
          <div className="mgrid">
            {(items ?? []).map((m) => (
              <button key={m.id} type="button" className="mcard" style={{ cursor: "pointer", textAlign: "left" }} onClick={() => pick(m)}>
                <div className="th"><img src={`/m/${m.shortId}?w=640`} alt={m.alt ?? ""} loading="lazy" /></div>
                <div className="mfoot"><span>{m.shortId}</span><span>{m.alt ? "ALT ✓" : tx.noAlt}</span></div>
              </button>
            ))}
          </div>
          {items && !items.length ? <p className="help">{tx.mediaLibraryEmpty}</p> : null}
        </div>
        <div className="mf"><Button onClick={() => onClose(null)}>{tx.cancel}</Button></div>
      </div>
    </div>
  );
}
