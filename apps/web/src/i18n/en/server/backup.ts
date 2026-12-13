/** UI strings for src/server/backup (English — the source of truth for the shape). */
const en = {
  unknownTable: (a: unknown) => `Unknown table ${a}`,
  tooManyColumns: "Too many columns",
  invalidBackupRepoFormat: "Invalid backup repo format",
  adminBackupRestoreSelect: "Admin → Backup → Restore: select every .ndjson file in this folder (multiple allowed), run the dry run, then restore.",
  automaticBackupFailed: "Automatic backup failed",
};

export default en;
