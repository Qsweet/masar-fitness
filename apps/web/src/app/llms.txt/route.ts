import { getPublishedArticles } from "@/server/blog";
import { getMembershipPasses, getMembershipPlans } from "@/server/catalog";
import { getPublishedContent } from "@/server/content/site-content";
import { buildLlmsTxt, buildYallaLlmsTxt } from "@/server/llms";
import { onlineLinkVisible } from "@/server/online/config";
import { clubOrigin, isYallaRequest, yallaHomeUrl } from "@/server/public-origin";

export const dynamic = "force-dynamic";

const TEXT_HEADERS = { "Content-Type": "text/plain; charset=utf-8" } as const;

/** لكل مضيف نصه (القرار 144). على مضيف النادي: نص عادي بحقائق النادي وروابط الصفحات والمقالات المنشورة. المنشور دائمًا، بلا معاينة. */
export async function GET(): Promise<Response> {
  if (await isYallaRequest()) {
    return new Response(buildYallaLlmsTxt(yallaHomeUrl()), { headers: TEXT_HEADERS });
  }
  const [ar, en] = await Promise.all([getPublishedContent("ar"), getPublishedContent("en")]);
  const dictionaries = { ar: ar.dictionary, en: en.dictionary };
  const text = buildLlmsTxt({
    origin: clubOrigin(),
    yallaUrl: yallaHomeUrl(),
    articles: await getPublishedArticles(),
    dictionaries,
    contact: ar.settings["club.contact"],
    hours: ar.settings["club.hours"],
    plans: await getMembershipPlans(),
    passes: await getMembershipPasses(),
    rating: ar.settings["club.rating"],
    onlineOpen: onlineLinkVisible(),
  });
  return new Response(text, { headers: TEXT_HEADERS });
}
