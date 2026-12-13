/** UI strings for src/server/links (English — the source of truth for the shape). */
const en = {
  timedOut: "Timed out",
  connectionFailed: "Connection failed",
  linkDown: (a: unknown) => `Link “${a}” is down`,
  consecutiveChecksFailed: (a: unknown, b: unknown) => `${a} consecutive checks failed: ${b}`,
  linkBackUp: (a: unknown) => `Link “${a}” is back up`,
};

export default en;
