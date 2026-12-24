import "server-only";
import { listActiveStoreOffers, type ActiveStoreOfferRow } from "@masar/db";
import { partnerCategoryImageSrc, type OfferEligibilityTier } from "@masar/domain";
import {
  curatedShowcaseOffers,
  type StoreOfferCardItem,
} from "@/components/store/store-showcase-data";
import { getDb } from "@/server/db";

const TIER_LABELS: Readonly<
  Record<OfferEligibilityTier, { readonly ar: string; readonly en: string }>
> = {
  any_active_member: { ar: "أعضاء مسار ويلا ستارت", en: "Masar & Yalla Start" },
  active_club_member: { ar: "أعضاء النادي", en: "Club Members" },
  active_azm_member: { ar: "مشتركو يلا ستارت", en: "Yalla Start Members" },
  vip_annual: { ar: "باقة السنة VIP", en: "VIP Annual" },
};

const PLACEHOLDER_CODES: Readonly<Record<ActiveStoreOfferRow["redemptionMode"], string>> = {
  shared_code: "MASAR-VIP",
  qr_voucher: "MASAR-PERK-QR",
  unique_code: "UNIQUE-CODE",
};

function mapDbOfferToCard(row: ActiveStoreOfferRow, isArabic: boolean): StoreOfferCardItem {
  const tier = TIER_LABELS[row.eligibilityTier];
  // رموز شكلية ثابتة فقط: هذه البطاقة تُسلسَل لكل زائر، والكود الحقيقي (`sharedCode`) لا يخرج إلا من
  // `claimStorePerkAction` بعد التحقق من أهلية العضو المسجّل.
  const sampleCode = PLACEHOLDER_CODES[row.redemptionMode];
  return {
    id: row.id,
    partnerName: isArabic ? row.partnerNameAr : row.partnerNameEn,
    city: isArabic ? row.cityAr : row.cityEn,
    category: row.category,
    imageSrc: partnerCategoryImageSrc(row.category),
    title: isArabic ? row.titleAr : row.titleEn,
    subtitle: isArabic ? row.subtitleAr : row.subtitleEn,
    benefitLabel: isArabic ? row.benefitLabelAr : row.benefitLabelEn,
    redemptionMode: row.redemptionMode,
    eligibilityLabel: isArabic ? tier.ar : tier.en,
    sampleCode,
    isFreeGift: row.benefitKind === "free_item",
    isLiveDb: true,
  };
}

/** يقرأ العروض الحية من قاعدة البيانات لصفحة `/store` مع رجوع آمن للعرض النموذجي عند خلو الجدول. */
export async function loadStoreOfferCards(
  isArabic: boolean,
): Promise<readonly StoreOfferCardItem[]> {
  try {
    const db = getDb();
    const club = await db.club.findFirst({ select: { id: true } });
    if (club === null) {
      return curatedShowcaseOffers(isArabic);
    }
    const rows = await listActiveStoreOffers(db, club.id);
    if (rows.length === 0) {
      return curatedShowcaseOffers(isArabic);
    }
    return rows.map((row) => mapDbOfferToCard(row, isArabic));
  } catch {
    return curatedShowcaseOffers(isArabic);
  }
}
