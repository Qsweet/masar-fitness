import { sitemapIndex } from "@/server/sitemap/entries";
import { loadSitemapInput, xmlResponse } from "@/server/sitemap/load";
import { sitemapIndexXml, urlsetXml } from "@/server/sitemap/xml";
import { isYallaRequest, yallaHomeUrl } from "@/server/public-origin";

// الاشتراكات من القاعدة والأصل من الإعداد: تُقرأ عند الطلب لا عند البناء
export const dynamic = "force-dynamic";

/**
 * فهرس خرائط الموقع (القرار 104): يشير إلى الأقسام غير الفارغة. يُخدَّم على المعاينة كما كانت الخريطة
 * الواحدة (القرار 9: الإغلاق بترويسة `noindex` من الوسيط، لا بإخفاء الملف)، و`robots.txt` لا يذكره هناك.
 * على مضيف يلا ستارت: خريطتها وحدها (القرار 144).
 */
export async function GET(): Promise<Response> {
  if (await isYallaRequest()) {
    // صفحة واحدة معتمدة: صفحات البرامج canonical لها، والباقي شاشات مشترك غير مفهرسة
    return xmlResponse(urlsetXml([{ loc: yallaHomeUrl(), alternates: {} }]));
  }
  return xmlResponse(sitemapIndexXml(sitemapIndex(await loadSitemapInput())));
}
