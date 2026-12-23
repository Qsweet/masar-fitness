/**
 * حمولة المقالات الثلاث التي كانت بيانات TypeScript في الموقع (القرار 46) ونُقلت إلى القاعدة (القرار
 * 124). ملف بيانات للاستيراد وحده: القاعدة مصدر الحقيقة بعده، ولا يقرؤه الموقع.
 */
import { readFileSync } from "node:fs";
import { articlePayload, isRecord, type ImportArticle } from "./article-payload";

const FILE = "legacy-articles.json";

/** يقرأ الحمولة ويتحقق من شكلها الخشن؛ ملف تالف يُسقط الاستيراد برسالة. */
export function legacyArticles(): readonly ImportArticle[] {
  const payload: unknown = JSON.parse(readFileSync(new URL(`./${FILE}`, import.meta.url), "utf8"));
  if (!isRecord(payload) || payload.v !== 1 || !Array.isArray(payload.articles)) {
    throw new Error(`${FILE}: إصدار الحمولة غير معروف`);
  }
  return payload.articles.map((item) => articlePayload(FILE, item));
}
