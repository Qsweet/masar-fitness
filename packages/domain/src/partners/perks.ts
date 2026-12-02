export const PARTNER_CATEGORIES = [
  "meals",
  "nutrition",
  "recovery",
  "apparel",
  "labs",
  "coffee",
] as const;

export type PartnerCategory = (typeof PARTNER_CATEGORIES)[number];

export const OFFER_BENEFIT_KINDS = [
  "percentage_discount",
  "fixed_discount",
  "free_item",
  "bundle",
] as const;

export type OfferBenefitKind = (typeof OFFER_BENEFIT_KINDS)[number];

export const OFFER_REDEMPTION_MODES = ["unique_code", "shared_code", "qr_voucher"] as const;
export type OfferRedemptionMode = (typeof OFFER_REDEMPTION_MODES)[number];

export const OFFER_ELIGIBILITY_TIERS = [
  "any_active_member",
  "active_club_member",
  "active_azm_member",
  "vip_annual",
] as const;

export type OfferEligibilityTier = (typeof OFFER_ELIGIBILITY_TIERS)[number];

export const OFFER_QUOTA_PERIODS = ["once", "weekly", "monthly"] as const;
export type OfferQuotaPeriod = (typeof OFFER_QUOTA_PERIODS)[number];

export interface PerkOfferFacts {
  readonly active: boolean;
  readonly eligibilityTier: OfferEligibilityTier;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}

export interface MemberPerkStatus {
  readonly hasActiveClub: boolean;
  readonly hasActiveAzm: boolean;
  readonly hasAnnualClub: boolean;
  readonly alreadyClaimedInPeriod: boolean;
}

export type EligibilityOutcome =
  | { readonly eligible: true }
  | {
      readonly eligible: false;
      readonly reason:
        | "offer_inactive"
        | "offer_expired"
        | "quota_reached"
        | "membership_required"
        | "azm_required"
        | "vip_required";
    };

const MS_PER_DAY = 86_400_000;
const DAYS_PER_WEEK = 7;
const MONTH_PAD = 2;
const ISO_WEEK_THURSDAY_OFFSET = 4;
const MIN_COUPON_CODE_LEN = 3;
const MAX_COUPON_CODE_LEN = 48;
const CSV_HEADER_TOKENS = new Set(["CODE", "COUPON", "VOUCHER", "PROMO", "الكود", "الرمز"]);
const CODE_SAFE_PATTERN = /^[A-Z0-9_-]+$/;

/** يحوّل نص ملف CSV أو قائمة أكواد ملصقة إلى مصفوفة أكواد فريدة صالحة للاستيراد. */
export function parsePartnerCodesCsv(rawText: string): readonly string[] {
  const seen = new Set<string>();
  const tokens = rawText.split(/[\r\n,;]+/);
  for (const raw of tokens) {
    const cleaned = raw.replace(/^["'\s]+|["'\s]+$/g, "").toUpperCase();
    if (
      cleaned.length < MIN_COUPON_CODE_LEN ||
      cleaned.length > MAX_COUPON_CODE_LEN ||
      CSV_HEADER_TOKENS.has(cleaned) ||
      !CODE_SAFE_PATTERN.test(cleaned)
    ) {
      continue;
    }
    seen.add(cleaned);
  }
  return [...seen];
}

/** يرجع المسار القياسي لصورة استوديو الفئة في `/store` عند عدم تحديد صورة مخصصة. */
export function partnerCategoryImageSrc(category: PartnerCategory): string {
  return `/store/perk-${category}.jpg`;
}

/** يحسب مفتاح الفترة الزمنية لحماية سقف الاستفادة لكل عضو (`UNIQUE(offer_id, customer_id, period_key)`). */
export function computePartnerPeriodKey(period: OfferQuotaPeriod, now: Date): string {
  if (period === "once") {
    return "once";
  }
  const year = now.getUTCFullYear();
  if (period === "monthly") {
    const month = String(now.getUTCMonth() + 1).padStart(MONTH_PAD, "0");
    return `${String(year)}-${month}`;
  }
  const utc = new Date(Date.UTC(year, now.getUTCMonth(), now.getUTCDate()));
  const dayNum = utc.getUTCDay() || DAYS_PER_WEEK;
  utc.setUTCDate(utc.getUTCDate() + ISO_WEEK_THURSDAY_OFFSET - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((utc.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / DAYS_PER_WEEK,
  );
  return `${String(utc.getUTCFullYear())}-W${String(weekNo).padStart(MONTH_PAD, "0")}`;
}

function checkTierEligibility(
  tier: OfferEligibilityTier,
  member: MemberPerkStatus,
): EligibilityOutcome {
  if (tier === "vip_annual") {
    return member.hasAnnualClub ? { eligible: true } : { eligible: false, reason: "vip_required" };
  }
  if (tier === "active_club_member") {
    return member.hasActiveClub
      ? { eligible: true }
      : { eligible: false, reason: "membership_required" };
  }
  if (tier === "active_azm_member") {
    return member.hasActiveAzm ? { eligible: true } : { eligible: false, reason: "azm_required" };
  }
  return member.hasActiveClub || member.hasActiveAzm
    ? { eligible: true }
    : { eligible: false, reason: "membership_required" };
}

/** يتحقق من أهلية العضو للاستفادة من عرض الشريك قبل كشف أي كود أو إصدار قسيمة QR. */
export function isMemberEligibleForPerk(
  offer: PerkOfferFacts,
  member: MemberPerkStatus,
  now: Date = new Date(),
): EligibilityOutcome {
  if (!offer.active || now.getTime() < offer.startsAt.getTime()) {
    return { eligible: false, reason: "offer_inactive" };
  }
  if (offer.endsAt !== null && now.getTime() > offer.endsAt.getTime()) {
    return { eligible: false, reason: "offer_expired" };
  }
  if (member.alreadyClaimedInPeriod) {
    return { eligible: false, reason: "quota_reached" };
  }
  return checkTierEligibility(offer.eligibilityTier, member);
}
