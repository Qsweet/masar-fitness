import "server-only";
import { latestReleaseTime, listMembershipPlanDates, oldestClubId } from "@masar/db";
import { getPublicPeople, getPublishedArticles } from "../blog";
import { publishedContentPaths } from "../content/content-paths";
import { getPublishedContent } from "../content/site-content";
import { getDb } from "../db";
import { getEnv } from "../env";
import { clubPhotoUrls } from "../site-identity";
import { loadStoreOfferCards } from "../store/queries";
import type { SitemapInput } from "./entries";

const XML_HEADERS = { "Content-Type": "application/xml; charset=utf-8" } as const;

/** مدخل الخرائط من القاعدة والإعداد عند الطلب: الباقات المعروضة الآن، وآخر إصدار محتوى، والمنشور. */
export async function loadSitemapInput(): Promise<SitemapInput> {
  const db = getDb();
  const clubId = await oldestClubId(db);
  const [plans, contentPublishedAt, content, articles, people, offers] = await Promise.all([
    listMembershipPlanDates(db, new Date()),
    clubId === null ? null : latestReleaseTime(db, clubId),
    getPublishedContent("ar"),
    getPublishedArticles(),
    getPublicPeople(),
    loadStoreOfferCards(true),
  ]);
  return {
    origin: getEnv().SITE_URL,
    plans,
    contentPublishedAt,
    articles,
    people,
    storeOpen: offers.length > 0,
    homeImages: clubPhotoUrls(),
    contentPaths: publishedContentPaths(content.settings),
  };
}

export function xmlResponse(body: string): Response {
  return new Response(body, { headers: XML_HEADERS });
}
