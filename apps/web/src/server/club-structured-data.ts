import {
  DAY_GROUPS,
  SOCIAL_IDS,
  upcomingPeriods,
  type AreaHours,
  type DayGroup,
  type SettingValues,
} from "@masar/domain";
import type { FaqEntry } from "@/components/home/faq";
import type { Locale } from "@/i18n/locales";
import type { JsonObject } from "./json-ld";

/**
 * حقائق النادي في البيانات المنظَّمة من الإعدادات المنشورة نفسها التي ترسم الصفحة (ADMIN_A3_CONTENT §5):
 * الهاتف والعنوان والخريطة من `club.contact`، وساعات النادي من `club.hours` (المعتاد، ثم كل فترة خاصة
 * لم تنتهِ بمداها)، والحسابات من `club.social`. فما يقرؤه محرك البحث هو ما يراه الزائر. ملف النادي على
 * Google في `sameAs` أيضًا (القرار 165). ولا `aggregateRating` ولا `Review` إطلاقًا: تقييم يعلنه النادي
 * عن نفسه غير مؤهَّل في إرشادات Google، والسطر الظاهر رابط إلى مصدره لا ترميز.
 */
export interface ClubData {
  readonly settings: SettingValues;
  /** اليوم بتقويم النادي: الفترات الخاصة المنتهية لا تُعلَن. */
  readonly today: string;
}

/** أيام كل مجموعة بأسماء schema.org. */
const DAY_GROUP_DAYS: Readonly<Record<DayGroup, readonly string[]>> = {
  satThu: ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
  fri: ["Friday"],
};
const CLOSED = "00:00";

function slots(area: AreaHours, extra: JsonObject = {}): JsonObject[] {
  return DAY_GROUPS.map((group) => ({
    "@type": "OpeningHoursSpecification",
    dayOfWeek: [...DAY_GROUP_DAYS[group]],
    opens: area[group].opens,
    closes: area[group].closes,
    ...extra,
  }));
}

/**
 * ساعات النادي (لا المسبح) بصيغة schema.org؛ الإغلاق قبل الافتتاح يعني بعد منتصف الليل. الفترة الخاصة
 * بـ`validFrom` و`validThrough`، والمغلقة بافتتاح وإغلاق عند منتصف الليل (صيغة schema.org للإغلاق).
 */
export function openingHours({ settings, today }: ClubData): JsonObject[] {
  const hours = settings["club.hours"];
  const specials = upcomingPeriods(hours, today).flatMap((period) => {
    const range = { validFrom: period.from, validThrough: period.to };
    return period.closed
      ? [
          {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: DAY_GROUPS.flatMap((group) => DAY_GROUP_DAYS[group]),
            opens: CLOSED,
            closes: CLOSED,
            ...range,
          },
        ]
      : slots(period.gym, range);
  });
  return [...slots(hours.gym), ...specials];
}

/** حسابات النادي ثم ملفه على Google، بلا فارغ ولا مكرر. */
function sameAsUrls(social: SettingValues["club.social"], mapUrl: string): string[] {
  const urls = [...SOCIAL_IDS.map((id) => social[id]), mapUrl].filter((url) => url !== "");
  return [...new Set(urls)];
}

/** خصائص النادي مكانًا: ما أُدخل وحده (البريد الفارغ لا يُعلَن). */
export function gymFacts({ settings }: ClubData, locale: Locale): JsonObject {
  const contact = settings["club.contact"];
  const social = settings["club.social"];
  const amenities = settings["home.facilities"].items
    .filter((item) => item.visible && !item.pending)
    .map((item) => ({
      "@type": "LocationFeatureSpecification",
      name: item.name[locale],
      value: true,
    }));
  return {
    telephone: contact.phone,
    ...(contact.email === "" ? {} : { email: contact.email }),
    foundingDate: settings["club.facts"].foundedYear,
    address: {
      "@type": "PostalAddress",
      streetAddress: contact.street[locale],
      addressLocality: contact.locality[locale],
      postalCode: contact.postalCode,
      addressCountry: "SA",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: Number(contact.latitude),
      longitude: Number(contact.longitude),
    },
    hasMap: contact.mapUrl,
    sameAs: sameAsUrls(social, contact.mapUrl),
    ...(amenities.length > 0 ? { amenityFeature: amenities } : {}),
  };
}

/** أسئلة الرئيسية الظاهرة بصيغة FAQPage: الأسئلة نفسها التي يرسمها قسم ‎#faq‎ (القرار 97). */
export function faqNode(pageUrl: string, entries: readonly FaqEntry[]): JsonObject {
  return {
    "@type": "FAQPage",
    "@id": `${pageUrl}#faq`,
    mainEntity: entries.map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: { "@type": "Answer", text: entry.answer },
    })),
  };
}
