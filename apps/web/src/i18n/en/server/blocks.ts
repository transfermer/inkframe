/** UI strings for src/server/blocks (English — the source of truth for the shape). */
const en = {
  textTooLongMax: (a: unknown) => `Text too long (max ${a} ${Number(a) === 1 ? "character" : "characters"})`,
  slugsOnlyContainLetters: "Slugs can only contain letters, numbers, - and _",
  text: (a: unknown, b: unknown) => `${a} “${b}”`,
  text2: (a: unknown, b: unknown) => `${a}: ${b}`,
  invalidFormat: "Invalid format",
  invalidUrl: (a: unknown, b: unknown) => `${a}: invalid URL (${b})`,
  notCompiledYetPlease: (a: unknown) => `${a}: not compiled yet, please save again`,
  onlyYoutubeVimeoCodepen: (a: unknown) => `${a}: only YouTube, Vimeo, CodePen, Spotify and Figma URLs are supported`,
  pageContentTooLarge: "Page content too large (max about 1.5 MB)",
  invalidBlockData: "Invalid block data",
  tooManyBlocksMax: (a: unknown) => `Too many blocks (max ${a})`,
  invalidBlock: (a: unknown) => `${a}: invalid block`,
  duplicateBlockId: (a: unknown) => `${a}: duplicate block id`,
  columnsBlockCantContain: (a: unknown) => `${a}: a columns block can’t contain another columns block`,
  columnItem: (a: unknown, b: unknown, c: unknown) => `${a} column ${b} item ${c}`,
  block: (a: unknown) => `Block ${a}`,
};

export default en;
