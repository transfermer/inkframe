/** UI strings for src/lib/seo (English — the source of truth for the shape). */
const en = {
  titleShort1035: "Title is short; 10–35 CJK characters (about 30–60 Latin characters) is recommended.",
  titleLongMayTruncated: "Title is long and may be truncated in search results.",
  missingDescription120160: "Missing description; 120–160 characters is recommended.",
  descriptionBitShort120: "Description is a bit short; 120–160 characters is recommended.",
  descriptionLongKeepUnder: "Description is long; keep it under 160 characters.",
  useLowercaseEnglishHyphens: "Use lowercase English and hyphens in the URL.",
  addLeastOneH2: "Add at least one H2 heading to help the structure.",
  bodyShort600Characters: "Body is short (600+ characters recommended).",
  imagesMissingAltText: (a: unknown) => `${a} images are missing alt text.`,
  noOgImageCover: "No OG image or cover set.",
};

export default en;
