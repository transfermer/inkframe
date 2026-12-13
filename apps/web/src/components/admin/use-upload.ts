"use client";

import tx from "@locale/components/admin/use-upload";
import { useState } from "react";
import { uploadMedia } from "@/server/actions/media";
import type { Media } from "@/server/db/schema";

/** Compress in the browser, then hand the variants to the uploadMedia Server Action. */
export function useUpload(onDone: (m: Media) => void, opts: { keepGps?: boolean } = {}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function upload(files: FileList | File[]) {
    setError(null);
    const { processImage, toUploadForm } = await import("@/lib/client/image");
    for (const f of Array.from(files)) {
      try {
        setBusy(tx.compressing(f.name));
        const img = await processImage(f, { keepGps: opts.keepGps });
        const total = img.variants.reduce((n, v) => n + v.blob.size, 0);
        setBusy(tx.uploadingSizesKb(f.name, img.variants.length, Math.round(total / 1024)));
        const r = await uploadMedia(toUploadForm(f, img));
        if (!r.ok) {
          setError(r.error);
          break;
        }
        onDone(r.data);
      } catch (e) {
        setError(e instanceof Error ? e.message : tx.uploadFailed);
        break;
      }
    }
    setBusy(null);
  }
  return { upload, busy, error };
}
