/** UI strings for src/server/mail (English — the source of truth for the shape). */
const en = {
  pleaseConfirmSubscription: (a: unknown) => `Please confirm your subscription to ${a}`,
  pStyleMargin0: (a: unknown, b: unknown) => `<p style="margin:0 0 16px">You (or someone) subscribed this address to new-post notifications from <b>${a}</b>.</p><p style="margin:0 0 20px">${b}</p><p style="margin:0;color:#6B6B66;font-size:13px">If this wasn’t you, just ignore this email and we won’t send you anything else.</p>`,
  confirmSubscription: "Confirm subscription →",
  link: (a: unknown) => `Link: ${a}`,
  someoneSubscribedAddressNew: (a: unknown, b: unknown) => `You (or someone) subscribed this address to new-post notifications from ${a}.

Confirm subscription: ${b}

If this wasn’t you, just ignore this email.`,
  divStyleFontFamily: (a: unknown, b: unknown, c: unknown) => `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;color:#6B6B66;margin-bottom:8px">New post</div><h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;font-weight:900">${a}</h1>${b}<p style="margin:0">${c}</p>`,
  readMore: "Read more →",
  dontWantTheseEmails: (a: unknown) => `Don’t want these emails? <a href="${a}" style="color:#111">Unsubscribe</a>`,
  readMoreUnsubscribe: (a: unknown, b: unknown, c: unknown, d: unknown) => `${a}

${b}

Read more: ${c}

Unsubscribe: ${d}`,
  commentsAwaitingModeration: (a: unknown, b: unknown) => `${a}: ${b} ${Number(b) === 1 ? "comment" : "comments"} awaiting moderation`,
  pStyleMargin02: (a: unknown, b: unknown) => `<p style="margin:0 0 12px">New comments are awaiting moderation:</p><ul style="padding-left:18px;margin:0 0 20px">${a}</ul><p style="margin:0">${b}</p>`,
  moderate: "Moderate →",
  turnOffAdminSubscribers: "You can turn this off in Admin → Subscribers → Owner notifications",
  commentsAwaitingModerationAdmin: (a: unknown, b: unknown, c: unknown) => `${a} ${Number(a) === 1 ? "comment" : "comments"} awaiting moderation:
${b}

${c}/admin/comments?status=pending`,
  postNoLongerPublic: "Post is no longer public",
};

export default en;
