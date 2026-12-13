/** UI strings for src/server/actions/subscribers (Traditional Chinese). Must match the English file key for key. */
import type en from "../../../en/server/actions/subscribers";

const zh: typeof en = {
  noSubscribersSelected: "沒有選取訂閱者",
  previousStatus: (a: unknown) => `原狀態 ${a}`,
  sendJobNotFound: "找不到寄送任務",
  jobHasAlreadyFinished: "此任務已結束",
  stoppedManually: "手動停止",
  sendJob: (a: unknown) => `寄送任務 #${a}`,
  stoppedAfterEmailsSent: (a: unknown) => `已寄 ${a} 封後停止`,
};

export default zh;
