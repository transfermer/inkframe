/** UI strings for src/server/actions/media (English — the source of truth for the shape). */
const en = {
  incompleteUploadData: "Incomplete upload data",
  unsupportedFileFormat: "Unsupported file format",
  svgNotAcceptedSecurity: "SVG is not accepted for security reasons",
  singleSizeExceeds4: "A single size exceeds 4 MB, please compress it first",
  fileContentDoesntMatch: "File content doesn’t match its format",
  sizes: (a: unknown, b: unknown) => `${a} ${Number(a) === 1 ? "size" : "sizes"} · ${b}`,
  mediaNotFound: "Media not found",
  permissionDenied: "Permission denied",
};

export default en;
