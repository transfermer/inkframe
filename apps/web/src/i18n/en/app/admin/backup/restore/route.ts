/** UI strings for src/app/admin/backup/restore/route (English — the source of truth for the shape). */
const en = {
  permissionDenied: "Permission denied",
  invalidFormatContentToo: "Invalid format or content too large",
  unsupportedTable: (a: unknown) => `Unsupported table ${a}`,
  notEmptySoRestore: (a: unknown) => `“${a}” is not empty, so “restore to empty site” can’t be used; use merge mode instead.`,
  notInkframeBackupFile: "Not an INKFRAME backup file",
  backupFile: "Backup file",
  rowsTables: (a: unknown, b: unknown, c: unknown, d: unknown) => `${a} · ${b} ${Number(b) === 1 ? "row" : "rows"} · ${c} ${Number(c) === 1 ? "table" : "tables"}${d}`,
  emptySite: "empty site",
  merge: "merge",
  backedUp: (a: unknown) => ` · backed up ${a}`,
  skip: (a: unknown) => `skip ${a}`,
  add: (a: unknown) => `add ${a}`,
  restoreComplete: "Restore complete",
  addedRowsSkippedRows: (a: unknown, b: unknown, c: unknown) => `${a} · added ${b} ${Number(b) === 1 ? "row" : "rows"} · skipped ${c} ${Number(c) === 1 ? "row" : "rows"}`,
  restoreFailed: (a: unknown) => `Restore failed: ${a}`,
  unknownError: "Unknown error",
};

export default en;
