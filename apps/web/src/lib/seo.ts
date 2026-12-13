/** Simple, explainable SEO heuristics (0–100) computed in the editor. */
import tx from "@locale/lib/seo";
export type SeoInput = { title: string; seoTitle?: string | null; description?: string | null; slug: string; source: string; hasOg: boolean };

const len = (s: string) => [...s].reduce((n, ch) => n + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1), 0);

export function seoScore(i: SeoInput) {
  const tips: string[] = [];
  let score = 0;
  const title = (i.seoTitle || i.title || "").trim();
  const tl = len(title);
  if (tl >= 20 && tl <= 70) score += 20;
  else tips.push(tl < 20 ? tx.titleShort1035 : tx.titleLongMayTruncated);
  const d = (i.description ?? "").trim();
  const dl = [...d].length;
  if (dl >= 50 && dl <= 160) score += 20;
  else tips.push(dl === 0 ? tx.missingDescription120160 : dl < 50 ? tx.descriptionBitShort120 : tx.descriptionLongKeepUnder);
  if (/^[a-z0-9-]+$/.test(i.slug) && i.slug.length <= 60) score += 10;
  else tips.push(tx.useLowercaseEnglishHyphens);
  const h2 = (i.source.match(/^##\s+/gm) ?? []).length;
  if (h2 >= 1) score += 15;
  else tips.push(tx.addLeastOneH2);
  const body = i.source.replace(/```[\s\S]*?```/g, "").replace(/<[^>]+>/g, "");
  if ([...body].length >= 600) score += 15;
  else tips.push(tx.bodyShort600Characters);
  const imgs = [...i.source.matchAll(/!\[([^\]]*)\]\(/g)];
  const noAlt = imgs.filter((m) => !m[1].trim()).length;
  if (noAlt === 0) score += 10;
  else tips.push(tx.imagesMissingAltText(noAlt));
  if (i.hasOg) score += 10;
  else tips.push(tx.noOgImageCover);
  return { score, tips };
}
