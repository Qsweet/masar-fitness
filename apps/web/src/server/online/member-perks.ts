import "server-only";
import type { OnlineGender, PartnerCategory } from "@masar/domain";
import { loadStoreOfferCards } from "@/server/store/queries";

export interface MemberPerkSpotlight {
  readonly id: string;
  readonly partnerName: string;
  readonly title: string;
  readonly benefitLabel: string;
  readonly category: PartnerCategory;
  readonly isFreeGift: boolean;
}

const FEMALE_PRIORITY: readonly PartnerCategory[] = [
  "meals",
  "apparel",
  "recovery",
  "coffee",
  "labs",
  "nutrition",
];

const MALE_PRIORITY: readonly PartnerCategory[] = [
  "nutrition",
  "meals",
  "apparel",
  "coffee",
  "recovery",
  "labs",
];

const MAX_SPOTLIGHT_PERKS = 3;

function categoryRank(category: PartnerCategory, gender: OnlineGender): number {
  const order = gender === "female" ? FEMALE_PRIORITY : MALE_PRIORITY;
  const idx = order.indexOf(category);
  return idx === -1 ? order.length : idx;
}

/**
 * يجلب أبرز 3 خصومات/هدايا حية من متجر الشركاء (`/ar/store`) مرتّبة حسب جنس المشترك
 * لعرضها في نافذة الهدايا الذكية داخل بوابة يلا ستارت بدون أي بيانات وهمية.
 */
export async function loadMemberPerkSpotlights(
  gender: OnlineGender,
): Promise<readonly MemberPerkSpotlight[]> {
  const cards = await loadStoreOfferCards(true);
  return [...cards]
    .sort((a, b) => categoryRank(a.category, gender) - categoryRank(b.category, gender))
    .slice(0, MAX_SPOTLIGHT_PERKS)
    .map((card) => ({
      id: card.id,
      partnerName: card.partnerName,
      title: card.title,
      benefitLabel: card.benefitLabel,
      category: card.category,
      isFreeGift: card.isFreeGift,
    }));
}
