import { sitemapIndex } from "@/server/sitemap/entries";
import { loadSitemapInput, xmlResponse } from "@/server/sitemap/load";
import { sitemapIndexXml } from "@/server/sitemap/xml";

// الاشتراكات من القاعدة والأصل من الإعداد: تُقرأ عند الطلب لا عند البناء
export const dynamic = "force-dynamic";

/**
 * فهرس خرائط الموقع (القرار 104): يشير إلى الأقسام غير الفارغة. يُخدَّم على المعاينة كما كانت الخريطة
 * الواحدة (القرار 9: الإغلاق بترويسة `noindex` من الوسيط، لا بإخفاء الملف)، و`robots.txt` لا يذكره هناك.
 */
export async function GET(): Promise<Response> {
  return xmlResponse(sitemapIndexXml(sitemapIndex(await loadSitemapInput())));
}
