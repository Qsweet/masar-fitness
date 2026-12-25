import "server-only";
import {
  hasActiveStoreOffer,
  listActiveStoreOffers,
  oldestClubId,
  type ActiveStoreOfferRow,
} from "@masar/db";
import { partnerCategoryImageSrc, type OfferEligibilityTier } from "@masar/domain";
import { cache } from "react";
import type { StoreOfferCardItem } from "@/components/store/store-offer";
import { getDb } from "@/server/db";
import { logger } from "@/server/logger";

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
  };
}

/**
 * العروض المفعّلة في لوحة الشركاء وحدها (قرار المالك 2026-12-24): بلا عرض مفعّل القائمة فارغة، ولا
 * نماذج مكانها. عطل القاعدة يُسجَّل ويُخفي العروض ولا يُسقط الصفحة.
 */
/** نادي الموقع العام: الأقدم، كما في المدونة والمحتوى والخريطة. */
const storeClubId = cache(() => oldestClubId(getDb()));

const loadActiveOfferRows = cache(async (): Promise<readonly ActiveStoreOfferRow[]> => {
  try {
    const clubId = await storeClubId();
    return clubId === null ? [] : await listActiveStoreOffers(getDb(), clubId);
  } catch (error) {
    logger.error("store.offers_failed", { error });
    return [];
  }
});

/** `cache` يجعل القراءة واحدة لكل طلب مهما تعدد المستدعون: بيانات صفحة المتجر الوصفية وجسمها. */
export async function loadStoreOfferCards(
  isArabic: boolean,
): Promise<readonly StoreOfferCardItem[]> {
  return (await loadActiveOfferRows()).map((row) => mapDbOfferToCard(row, isArabic));
}

/**
 * المتجر مفتوح حين فيه عرض شريك مفعّل وسارٍ: شرط ظهور رابطه في التنقل، وهو نفسه شرط فهرسة صفحته
 * ودخولها الخريطة (الشرط مشترك في `@masar/db`). قراءة وجود خفيفة مرة لكل طلب، لأن إطار كل صفحة يسألها.
 * عطل القاعدة يُسجَّل ويُخفي الرابط ولا يُسقط الصفحة.
 */
export const isStoreOpen = cache(async (): Promise<boolean> => {
  try {
    const clubId = await storeClubId();
    return clubId === null ? false : await hasActiveStoreOffer(getDb(), clubId);
  } catch (error) {
    logger.error("store.open_check_failed", { error });
    return false;
  }
});
