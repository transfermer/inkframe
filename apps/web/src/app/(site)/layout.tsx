import type { ReactNode } from "react";
import { Beacon } from "@/components/beacon";
import { SiteFooter } from "@/components/site";
import { getSettingsCached } from "@/server/cached";

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const settings = await getSettingsCached();
  return (
    <>
      {children}
      <SiteFooter settings={settings} />
      {settings.analytics.enabled ? <Beacon skipSignedIn={settings.analytics.excludeSignedIn} /> : null}
    </>
  );
}
