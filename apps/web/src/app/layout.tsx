import { LANG_TAG } from "@/i18n/locale";
import "@inkframe/ui/fonts";
import "@inkframe/ui/styles.css";
import "@inkframe/ui/sections.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "INKFRAME", template: "%s — INKFRAME" },
  generator: "INKFRAME",
};

export const viewport: Viewport = { themeColor: "#F2F1EC", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={LANG_TAG}>
      <body>{children}</body>
    </html>
  );
}
