import tx from "@locale/app/admin/settings/page";
import { Top } from "@/components/admin/top";
import { RevalidateButton } from "@/components/admin/revalidate-button";
import { SettingsForm } from "@/components/admin/settings-form";
import t from "@locale/common";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { getEnv, platform } from "@/server/db";
import { getSettings } from "@/server/settings";

export default async function SettingsPage() {
  const user = await requireUserPage();
  if (!can(user.role, "settings.manage")) return <div className="adm-body"><div className="err">{tx.permissionDeniedOnlyAdmins}</div></div>;
  const [settings, env] = await Promise.all([getSettings(), getEnv()]);
  return (
    <>
      <Top crumb={t.admin.nav.settings}><RevalidateButton /></Top>
      <div className="adm-body">
        <h1>{t.admin.nav.settings}</h1>
        <SettingsForm initial={settings} envDriver={env.STORAGE_DRIVER ?? ""} platform={platform.name} />
      </div>
    </>
  );
}
