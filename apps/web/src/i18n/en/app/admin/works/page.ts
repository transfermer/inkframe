/** UI strings for src/app/admin/works/page (English — the source of truth for the shape). */
const en = {
  permissionDenied: "Permission denied.",
  newWork: "New work",
  worksLinkedGithubRepo: (a: unknown) => `Works linked to a GitHub repo sync stars / forks / description / language / topics / last push every ${a} ${Number(a) === 1 ? "hour" : "hours"} via the scheduler (conditional requests; pages regenerate only when values change).`,
  work: "Work",
  status: "Status",
  sync: "Sync",
  updated: "Updated",
  published: "Published",
  draft: "Draft",
  waitingSync: "Waiting for sync",
  noWorksYet: "No works yet.",
};

export default en;
