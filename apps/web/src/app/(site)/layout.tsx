import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site";
import { getSettingsCached } from "@/server/cached";

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const settings = await getSettingsCached();
  return (
    <>
      {children}
      <SiteFooter settings={settings} />
    </>
  );
}
