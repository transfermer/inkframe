import { BackupManager } from "@/components/admin/backup-manager";
import { Top } from "@/components/admin/top";
import { t } from "@/i18n/zh-Hant";
import { fmtDate, fmtTime } from "@/lib/format";
import { can } from "@/lib/rbac";
import { requireUserPage } from "@/server/auth/session";
import { BACKUP_TABLES, backupConfigured, backupStatus } from "@/server/backup";
import { getEnv } from "@/server/db";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  const user = await requireUserPage();
  if (!can(user.role, "backup.manage")) return <div className="adm-body"><div className="err">權限不足：備份與還原僅限管理員。</div></div>;
  const [settings, env, status] = await Promise.all([getSettings(), getEnv(), backupStatus()]);
  const tz = settings.site.timezone;
  return (
    <>
      <Top crumb={`${t.admin.groups.system} / ${t.admin.nav.backup}`}>
        <span className="mono muted">格式 inkframe-backup v1 · NDJSON</span>
      </Top>
      <div className="adm-body">
        <h1>{t.admin.nav.backup}</h1>
        <BackupManager
          order={[...BACKUP_TABLES]}
          settings={settings.backup}
          canSettings={can(user.role, "settings.manage")}
          view={{
            configured: backupConfigured(settings, env),
            token: !!env.BACKUP_GITHUB_TOKEN,
            last: status.last,
            running: status.running,
            hasBlobTable: true,
            lastWhen: status.last ? `${fmtDate(status.last.at, "ymd", tz)} ${fmtTime(status.last.at, tz)}` : "",
          }}
        />
      </div>
    </>
  );
}
