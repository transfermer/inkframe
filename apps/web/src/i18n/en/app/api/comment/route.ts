/** UI strings for src/app/api/comment/route (English — the source of truth for the shape). */
const en = {
  invalidData: "Invalid data",
  connectionHasBeenBlocked: "Your connection has been blocked",
  tooManyCommentsTry: (a: unknown) => `Too many comments, try again in ${a} ${Number(a) === 1 ? "minute" : "minutes"}`,
  submitFailed: "Submit failed",
};

export default en;
