import { Top } from "@/components/admin/top";
import { NotificationsList } from "@/components/notifications-list";
import { t } from "@/i18n/zh-Hant";
import { requireUserPage } from "@/server/auth/session";
import { listNotifications } from "@/server/notifications-query";
import { getSettings } from "@/server/settings";

export default async function NotificationsPage() {
  const user = await requireUserPage();
  const [rows, s] = await Promise.all([listNotifications(user.id), getSettings()]);
  return (
    <>
      <Top crumb={`${t.admin.groups.interact} / ${t.admin.nav.notifications}`} />
      <div className="adm-body" style={{ maxWidth: 960 }}>
        <h1>{t.admin.nav.notifications}</h1>
        <NotificationsList rows={rows} tz={s.site.timezone} />
      </div>
    </>
  );
}
