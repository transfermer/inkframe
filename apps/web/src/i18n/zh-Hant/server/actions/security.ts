/** UI strings for src/server/actions/security (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/security";

const zh: typeof en = {
  invalidIpCidr: "IP 或 CIDR 格式不正確",
  invalidField: "欄位不正確",
  invalidMatchType: "比對方式不正確",
  invalidAction: "動作不正確",
  pleaseEnterMatchValue: "請輸入比對值",
  invalidRegularExpression: "正規表示式無效",
  invalidKeywordRegularExpression: (a: unknown) => `關鍵字正規表示式無效：${a}`,
  securityCommentSettings: "安全與留言設定",
  clearEventLog: "清除事件紀錄",
  manualCleanup: "手動清理",
};

export default zh;
