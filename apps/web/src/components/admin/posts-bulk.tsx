"use client";

import tx from "@locale/components/admin/posts-bulk";
import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { bulkSetStatus } from "@/server/actions/posts";

const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>("input.chk[name=pid]"));

/** Bulk status bar for the server-rendered posts table (checkboxes are plain inputs name="pid"). */
export function PostsBulkBar() {
  const router = useRouter();
  const [n, setN] = useState(0);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  useEffect(() => {
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.matches?.("input.chk[data-all]")) boxes().forEach((b) => (b.checked = t.checked));
      if (t.matches?.("input.chk")) setN(boxes().filter((b) => b.checked).length);
    };
    document.addEventListener("change", onChange);
    return () => document.removeEventListener("change", onChange);
  }, []);
  const apply = (status: "published" | "draft") =>
    start(async () => {
      setMsg(null);
      const ids = boxes().filter((b) => b.checked).map((b) => Number(b.value));
      const r = await bulkSetStatus(ids, status);
      if (!r.ok) return setMsg({ tone: "err", text: r.error });
      setMsg({ tone: "ok", text: tx.postsPublicPagesMarked(r.data.changed, status === "published" ? tx.publish : tx.switchDraft) });
      boxes().forEach((b) => (b.checked = false));
      const all = document.querySelector<HTMLInputElement>("input.chk[data-all]");
      if (all) all.checked = false;
      setN(0);
      router.refresh();
    });
  return (
    <>
      {msg ? <div className={msg.tone} role="status">{msg.text}</div> : null}
      <div className="bulk">
        <span className="mono">{tx.selected} {n}</span>
        <Button small disabled={!n || busy} onClick={() => apply("published")}>{tx.bulkPublish}</Button>
        <Button small disabled={!n || busy} onClick={() => apply("draft")}>{tx.bulkSwitchDraft}</Button>
      </div>
    </>
  );
}
