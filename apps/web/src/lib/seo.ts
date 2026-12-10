/** Simple, explainable SEO heuristics (0–100) computed in the editor. */
export type SeoInput = { title: string; seoTitle?: string | null; description?: string | null; slug: string; source: string; hasOg: boolean };

const len = (s: string) => [...s].reduce((n, ch) => n + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1), 0);

export function seoScore(i: SeoInput) {
  const tips: string[] = [];
  let score = 0;
  const title = (i.seoTitle || i.title || "").trim();
  const tl = len(title);
  if (tl >= 20 && tl <= 70) score += 20;
  else tips.push(tl < 20 ? "標題偏短，建議 10–35 個中文字。" : "標題過長，搜尋結果可能被截斷。");
  const d = (i.description ?? "").trim();
  const dl = [...d].length;
  if (dl >= 50 && dl <= 160) score += 20;
  else tips.push(dl === 0 ? "缺少描述，建議 120–160 字。" : dl < 50 ? "描述略短，建議 120–160 字。" : "描述過長，建議 160 字以內。");
  if (/^[a-z0-9-]+$/.test(i.slug) && i.slug.length <= 60) score += 10;
  else tips.push("網址建議使用英文小寫與連字號。");
  const h2 = (i.source.match(/^##\s+/gm) ?? []).length;
  if (h2 >= 1) score += 15;
  else tips.push("加入至少一個 H2 小標，幫助結構化。");
  const body = i.source.replace(/```[\s\S]*?```/g, "").replace(/<[^>]+>/g, "");
  if ([...body].length >= 600) score += 15;
  else tips.push("內文偏短（建議 600 字以上）。");
  const imgs = [...i.source.matchAll(/!\[([^\]]*)\]\(/g)];
  const noAlt = imgs.filter((m) => !m[1].trim()).length;
  if (noAlt === 0) score += 10;
  else tips.push(`${noAlt} 張圖片缺少替代文字。`);
  if (i.hasOg) score += 10;
  else tips.push("尚未設定 OG 圖片或封面。");
  return { score, tips };
}
