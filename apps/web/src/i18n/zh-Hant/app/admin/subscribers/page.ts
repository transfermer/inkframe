/** UI strings for src/app/admin/subscribers/page (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../../en/app/admin/subscribers/page";

const zh: typeof en = {
  exportCsv: "匯出 CSV",
  permissionDeniedSubscriberManagement: "權限不足：訂閱者管理僅限管理員。",
  siteSubscribe: "前台 /subscribe ↗",
  mailServiceNotConfigured: "尚未設定寄信服務：請設定",
  and: "與",
  senderAddressMustOwn: "（寄件地址須在 Resend 驗證過的自有網域，workers.dev 無法驗證）。設定前前台不顯示訂閱表單、也不會寄任何信。",
  emailSubscriptionsTurnedOff: "Email 訂閱已在下方設定中關閉：前台不顯示表單、排程不寄信。",
  confirmed: "已確認",
  pending: "待確認",
  unsubscribed: "已取消",
  sentTodayUtc: "今日已寄（UTC）",
  sentMonth: "本月已寄",
  all: "全部",
};

export default zh;
