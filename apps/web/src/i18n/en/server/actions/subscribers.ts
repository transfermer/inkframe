/** UI strings for src/server/actions/subscribers (English — the source of truth for the shape). */
const en = {
  noSubscribersSelected: "No subscribers selected",
  previousStatus: (a: unknown) => `Previous status ${a}`,
  sendJobNotFound: "Send job not found",
  jobHasAlreadyFinished: "This job has already finished",
  stoppedManually: "Stopped manually",
  sendJob: (a: unknown) => `Send job #${a}`,
  stoppedAfterEmailsSent: (a: unknown) => `Stopped after ${a} ${Number(a) === 1 ? "email" : "emails"} sent`,
};

export default en;
