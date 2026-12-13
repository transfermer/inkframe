/** UI strings for src/components/admin/analytics-settings (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/components/admin/analytics-settings";

const zh: typeof en = {
  analyticsSettingsSaved: "已儲存統計設定",
  enableAnalyticsNoCookies: "啟用統計（不使用 Cookie、不儲存 IP）",
  dontCountSignedViews: "不計算已登入的瀏覽（站長與團隊）",
  sendSiteAnalyticsReport: "每週一寄送站內統計報告",
  dataRetentionDays: "資料保留天數",
  dailyStatsOlderThan: "超過保留天數的每日統計由排程刪除。訪客雜湊每天更換、隔天刪除，無法回推 IP。瀏覽器開啟「請勿追蹤 / GPC」時不計入。",
  saveSettings: "儲存設定",
};

export default zh;
