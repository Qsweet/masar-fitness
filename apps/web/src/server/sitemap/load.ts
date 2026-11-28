import "server-only";
import { latestReleaseTime, listMembershipPlanDates, oldestClubId } from "@masar/db";
import { getPublishedArticles } from "../blog";
import { getDb } from "../db";
import { getEnv } from "../env";
import { clubPhotoUrls } from "../site-identity";
import type { SitemapInput } from "./entries";

const XML_HEADERS = { "Content-Type": "application/xml; charset=utf-8" } as const;

/** مدخل الخرائط من القاعدة والإعداد عند الطلب: الباقات المعروضة الآن، وآخر إصدار محتوى، والمنشور. */
export async function loadSitemapInput(): Promise<SitemapInput> {
  const db = getDb();
  const clubId = await oldestClubId(db);
  const [plans, contentPublishedAt] = await Promise.all([
    listMembershipPlanDates(db, new Date()),
    clubId === null ? null : latestReleaseTime(db, clubId),
  ]);
  return {
    origin: getEnv().SITE_URL,
    plans,
    contentPublishedAt,
    articles: getPublishedArticles(),
    homeImages: clubPhotoUrls(),
  };
}

export function xmlResponse(body: string): Response {
  return new Response(body, { headers: XML_HEADERS });
}
