/** UI strings for src/server/mail (Traditional Chinese). Must match the English file key for key. */
import type en from "../../en/server/mail";

const zh: typeof en = {
  pleaseConfirmSubscription: (a: unknown) => `請確認訂閱 ${a}`,
  pStyleMargin0: (a: unknown, b: unknown) => `<p style="margin:0 0 16px">你（或某人）用這個信箱訂閱了 <b>${a}</b> 的新文章通知。</p><p style="margin:0 0 20px">${b}</p><p style="margin:0;color:#6B6B66;font-size:13px">如果不是你本人，忽略這封信即可，我們不會再寄任何信給你。</p>`,
  confirmSubscription: "確認訂閱 →",
  link: (a: unknown) => `連結：${a}`,
  someoneSubscribedAddressNew: (a: unknown, b: unknown) => `你（或某人）用這個信箱訂閱了 ${a} 的新文章通知。

確認訂閱：${b}

如果不是你本人，忽略這封信即可。`,
  divStyleFontFamily: (a: unknown, b: unknown, c: unknown) => `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;color:#6B6B66;margin-bottom:8px">新文章</div><h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;font-weight:900">${a}</h1>${b}<p style="margin:0">${c}</p>`,
  readMore: "閱讀全文 →",
  dontWantTheseEmails: (a: unknown) => `不想再收到？<a href="${a}" style="color:#111">取消訂閱</a>`,
  readMoreUnsubscribe: (a: unknown, b: unknown, c: unknown, d: unknown) => `${a}

${b}

閱讀全文：${c}

取消訂閱：${d}`,
  commentsAwaitingModeration: (a: unknown, b: unknown) => `${a}：${b} 則留言待審核`,
  pStyleMargin02: (a: unknown, b: unknown) => `<p style="margin:0 0 12px">有新的留言等待審核：</p><ul style="padding-left:18px;margin:0 0 20px">${a}</ul><p style="margin:0">${b}</p>`,
  moderate: "前往審核 →",
  turnOffAdminSubscribers: "此通知可在 後台 → 訂閱者 → 站長通知 關閉",
  commentsAwaitingModerationAdmin: (a: unknown, b: unknown, c: unknown) => `${a} 則留言待審核：
${b}

${c}/admin/comments?status=pending`,
  postNoLongerPublic: "文章已不公開",
};

export default zh;
