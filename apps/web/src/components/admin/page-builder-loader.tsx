"use client";

import tx from "@locale/components/admin/page-builder-loader";
import dynamic from "next/dynamic";
import type { BuilderInitial, BuilderOptions } from "./page-builder";

type Rev = { id: number; version: number; kind: string; title: string; note: string | null; createdAt: number };

/** The builder (dnd-kit, preview renderer) is a client-only chunk: never server-rendered, never in the Worker. */
const PageBuilder = dynamic(() => import("./page-builder"), {
  ssr: false,
  loading: () => <div className="ed-loading">{tx.loadingBlockEditor}</div>,
});

export function PageBuilderLoader(props: { initial: BuilderInitial; revisions: Rev[]; options: BuilderOptions; tz: string }) {
  return <PageBuilder {...props} />;
}
