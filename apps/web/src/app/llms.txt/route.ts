import { getPublishedArticles } from "@/server/blog";
import { getEnv } from "@/server/env";
import { getPublishedContent } from "@/server/content/site-content";
import { buildLlmsTxt } from "@/server/llms";

export const dynamic = "force-dynamic";

/** ‎/llms.txt‎: نص عادي بحقائق النادي وروابط الصفحات والمقالات المنشورة. المنشور دائمًا، بلا معاينة. */
export async function GET(): Promise<Response> {
  const [ar, en] = await Promise.all([getPublishedContent("ar"), getPublishedContent("en")]);
  const dictionaries = { ar: ar.dictionary, en: en.dictionary };
  const text = buildLlmsTxt({
    origin: getEnv().SITE_URL,
    articles: await getPublishedArticles(),
    dictionaries,
    contact: ar.settings["club.contact"],
  });
  return new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
