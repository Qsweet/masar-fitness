import "server-only";
import { listLiveShowcaseOffers, oldestClubId, type LiveShowcaseOffer } from "@masar/db";
import { cache } from "react";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import {
  toShowcaseViews,
  validUntil,
  type ShowcaseOfferView,
} from "@/components/offers/offer-view";
import type { ClubContact } from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { isCheckoutEnabled } from "./checkout/flag";
import { getDb } from "./db";
import type { ShowcaseOfferData } from "./structured-data-pages";
import { logger } from "./logger";

/**
 * عروض الواجهة السارية لحظة الطلب (القرار 117) لنادي الموقع: ما في نافذته وخصمه داخل السعر الآن. لحظة
 * واحدة وقراءة واحدة لكل طلب مهما تعدد المستدعون. القسم ثانوي: عطل القراءة يُسجَّل ولا يُسقط الصفحة.
 */
export interface PublicShowcase {
  readonly offers: readonly LiveShowcaseOffer[];
  readonly now: Date;
  /** منطقة نادي الموقع (`clubs.timezone`): بها يُكتب تاريخ النهاية ويُحسب «اليوم». */
  readonly timeZone: string;
}

async function loadShowcase(): Promise<PublicShowcase> {
  const now = new Date();
  const empty = { offers: [], now, timeZone: CLUB_TIME_ZONE };
  try {
    const db = getDb();
    const clubId = await oldestClubId(db);
    if (clubId === null) {
      return empty;
    }
    const [offers, club] = await Promise.all([
      listLiveShowcaseOffers(db, clubId, now),
      db.club.findUnique({ where: { id: clubId }, select: { timezone: true } }),
    ]);
    return { offers, now, timeZone: club?.timezone ?? CLUB_TIME_ZONE };
  } catch (error) {
    logger.error("showcase.read_failed", { error });
    return empty;
  }
}

export const getShowcase = cache(loadShowcase);

/** العروض السارية جاهزة للرسم بلغة الصفحة ونصوصها المحلولة وواتساب النادي المنشور. */
export async function getShowcaseViews(
  locale: Locale,
  dictionary: Dictionary,
  contact: ClubContact,
): Promise<ShowcaseOfferView[]> {
  const { offers, now, timeZone } = await getShowcase();
  return toShowcaseViews(offers, {
    timeZone,
    locale,
    dictionary,
    contact,
    checkoutEnabled: isCheckoutEnabled(),
    now,
  });
}

/** عروض الواجهة السارية بسعر معروض لباقة، للبيانات المنظَّمة بأرقامها الحقيقية لا بنصوص البطاقة. */
export async function getShowcaseOfferData(locale: Locale): Promise<ShowcaseOfferData[]> {
  const { offers, timeZone } = await getShowcase();
  return offers.flatMap(({ record, quote }) =>
    record.product === null || quote === null || !record.content.showPrice
      ? []
      : [
          {
            id: record.id,
            name: record.content.title[locale],
            planSlug: record.product.slug,
            planName: record.product.name[locale],
            total: quote.total,
            validUntil: validUntil(record.window?.endsAt ?? null, timeZone),
          },
        ],
  );
}
