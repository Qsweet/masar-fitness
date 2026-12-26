import "server-only";
import { loadServiceSaleReadiness } from "@masar/db";
import type { HoursSetting, ServiceSaleGap } from "@masar/domain";
import { agreementLinks } from "../checkout/agreement";
import { getPublishedContent } from "../content/site-content";
import { getDb } from "../db";

/**
 * ما يحكم بيع الخدمة وحجزها من المحتوى **المنشور** (القرار 178): ساعات المرفق (`club.hours`)، وهل الشروط
 * وسياسة الاسترجاع منشورتان. معاينة موظف لمسودة لا تغيّر ما يُفرض.
 */
export async function publishedFacilityHours(): Promise<HoursSetting> {
  return (await getPublishedContent("ar")).settings["club.hours"];
}

/**
 * ما ينقص الخدمة لتُباع، أو null إن لم يوجد منتج خدمة فعّال بهذا الاسم. تقرؤه اللوحة لتعرض القائمة، ويقرؤه
 * مسار الشراء قبل التسعير وقبل الطلب.
 */
export async function getServiceSaleGaps(slug: string): Promise<readonly ServiceSaleGap[] | null> {
  const { settings } = await getPublishedContent("ar");
  const readiness = await loadServiceSaleReadiness(getDb(), {
    slug,
    facilityHours: settings["club.hours"],
    termsPublished: agreementLinks(settings, "ar") !== null,
    now: new Date(),
  });
  return readiness?.gaps ?? null;
}
