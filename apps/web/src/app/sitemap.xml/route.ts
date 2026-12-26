import { getPublishedContent } from "@/server/content/site-content";
import { yallaSitemapUrls } from "@/server/online/legal";
import { sitemapIndex } from "@/server/sitemap/entries";
import { loadSitemapInput, xmlResponse } from "@/server/sitemap/load";
import { sitemapIndexXml, urlsetXml } from "@/server/sitemap/xml";
import { isYallaRequest } from "@/server/public-origin";

// الاشتراكات من القاعدة والأصل من الإعداد: تُقرأ عند الطلب لا عند البناء
export const dynamic = "force-dynamic";

/**
 * فهرس خرائط الموقع (القرار 104): يشير إلى الأقسام غير الفارغة. يُخدَّم على المعاينة كما كانت الخريطة
 * الواحدة (القرار 9: الإغلاق بترويسة `noindex` من الوسيط، لا بإخفاء الملف)، و`robots.txt` لا يذكره هناك.
 * على مضيف يلا ستارت: خريطتها وحدها (القرار 144): الأولى، وصفحتاها القانونيتان المنشورتان.
 */
export async function GET(): Promise<Response> {
  if (await isYallaRequest()) {
    // صفحات البرامج canonical للأولى، والباقي شاشات مشترك غير مفهرسة
    return xmlResponse(urlsetXml(yallaSitemapUrls((await getPublishedContent("ar")).settings)));
  }
  return xmlResponse(sitemapIndexXml(sitemapIndex(await loadSitemapInput())));
}
