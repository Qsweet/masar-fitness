import { createHash } from "node:crypto";
import type {
  OfferBenefitKind,
  OfferEligibilityTier,
  OfferQuotaPeriod,
  OfferRedemptionMode,
  PartnerCategory,
} from "@masar/domain";
import type { Db } from "../client";

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export interface AdminPartnerOfferRow {
  readonly id: string;
  readonly partnerId: string;
  readonly titleAr: string;
  readonly titleEn: string;
  readonly subtitleAr: string;
  readonly subtitleEn: string;
  readonly benefitKind: OfferBenefitKind;
  readonly benefitLabelAr: string;
  readonly benefitLabelEn: string;
  readonly redemptionMode: OfferRedemptionMode;
  readonly sharedCode: string | null;
  readonly eligibilityTier: OfferEligibilityTier;
  readonly quotaPeriod: OfferQuotaPeriod;
  readonly active: boolean;
  readonly availableCodesCount: number;
  readonly totalClaimsCount: number;
  readonly redeemedCount: number;
  readonly gmvMinor: number;
}

export interface AdminPartnerRow {
  readonly id: string;
  readonly slug: string;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly category: PartnerCategory;
  readonly cityAr: string;
  readonly cityEn: string;
  readonly websiteUrl: string | null;
  readonly commissionBps: number;
  readonly hasPortalPin: boolean;
  readonly active: boolean;
  readonly offers: readonly AdminPartnerOfferRow[];
}

export interface CreateAdminPartnerInput {
  readonly clubId: string;
  readonly slug: string;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly category: PartnerCategory;
  readonly cityAr: string;
  readonly cityEn: string;
  readonly websiteUrl?: string | null;
  readonly commissionBps?: number;
  readonly portalPin?: string | null;
}

export interface CreateAdminPartnerOfferInput {
  readonly clubId: string;
  readonly partnerId: string;
  readonly titleAr: string;
  readonly titleEn: string;
  readonly subtitleAr: string;
  readonly subtitleEn: string;
  readonly benefitKind: OfferBenefitKind;
  readonly benefitLabelAr: string;
  readonly benefitLabelEn: string;
  readonly redemptionMode: OfferRedemptionMode;
  readonly sharedCode?: string | null;
  readonly eligibilityTier: OfferEligibilityTier;
  readonly quotaPeriod: OfferQuotaPeriod;
}

/** يقرأ جميع الشركاء وعروضهم ومخزون الأكواد والمبيعات (GMV) للوحة الإدارة (`/admin/partners`). */
export async function listAdminPartners(db: Db, clubId: string): Promise<AdminPartnerRow[]> {
  const partners = await db.partner.findMany({
    where: { clubId },
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    include: {
      offers: {
        orderBy: [{ active: "desc" }, { createdAt: "desc" }],
        include: {
          codePool: { where: { claimedAt: null }, select: { id: true } },
          redemptions: { select: { status: true, reportedOrderMinor: true } },
        },
      },
    },
  });

  return partners.map((p) => ({
    id: p.id,
    slug: p.slug,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    category: p.category as PartnerCategory,
    cityAr: p.cityAr,
    cityEn: p.cityEn,
    websiteUrl: p.websiteUrl,
    commissionBps: p.commissionBps,
    hasPortalPin: p.portalPinDigest !== null,
    active: p.active,
    offers: p.offers.map((o) => {
      let redeemedCount = 0;
      let gmvMinor = 0;
      for (const r of o.redemptions) {
        if (r.status === "redeemed") {
          redeemedCount += 1;
          gmvMinor += r.reportedOrderMinor ?? 0;
        }
      }
      return {
        id: o.id,
        partnerId: o.partnerId,
        titleAr: o.titleAr,
        titleEn: o.titleEn,
        subtitleAr: o.subtitleAr,
        subtitleEn: o.subtitleEn,
        benefitKind: o.benefitKind as OfferBenefitKind,
        benefitLabelAr: o.benefitLabelAr,
        benefitLabelEn: o.benefitLabelEn,
        redemptionMode: o.redemptionMode as OfferRedemptionMode,
        sharedCode: o.sharedCode,
        eligibilityTier: o.eligibilityTier as OfferEligibilityTier,
        quotaPeriod: o.quotaPeriod as OfferQuotaPeriod,
        active: o.active,
        availableCodesCount: o.codePool.length,
        totalClaimsCount: o.redemptions.length,
        redeemedCount,
        gmvMinor,
      };
    }),
  }));
}

/** ينشئ شريكًا تجاريًا جديدًا في النادي مع تشفير رمز دخول بوابة الشريك (`portalPinDigest`). */
export async function createAdminPartner(
  db: Db,
  input: CreateAdminPartnerInput,
): Promise<{ readonly id: string; readonly slug: string }> {
  const cleanPin = input.portalPin?.trim() ?? "";
  const created = await db.partner.create({
    data: {
      clubId: input.clubId,
      slug: input.slug,
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      category: input.category,
      cityAr: input.cityAr,
      cityEn: input.cityEn,
      websiteUrl: input.websiteUrl ?? null,
      commissionBps: input.commissionBps ?? 0,
      portalPinDigest: cleanPin.length > 0 ? sha256Hex(cleanPin) : null,
      active: true,
    },
    select: { id: true, slug: true },
  });
  return created;
}

/** يفعّل أو يوقف شريكًا محددًا ضمن نطاق النادي. */
export async function toggleAdminPartnerActive(
  db: Db,
  clubId: string,
  partnerId: string,
  active: boolean,
): Promise<boolean> {
  const res = await db.partner.updateMany({
    where: { id: partnerId, clubId },
    data: { active },
  });
  return res.count > 0;
}

/** ينشئ عرضًا أو قسيمة جديدة تحت شريك تابع للنادي. */
export async function createAdminPartnerOffer(
  db: Db,
  input: CreateAdminPartnerOfferInput,
): Promise<{ readonly id: string } | null> {
  const partner = await db.partner.findFirst({
    where: { id: input.partnerId, clubId: input.clubId },
    select: { id: true },
  });
  if (partner === null) {
    return null;
  }
  const created = await db.partnerOffer.create({
    data: {
      partnerId: partner.id,
      titleAr: input.titleAr,
      titleEn: input.titleEn,
      subtitleAr: input.subtitleAr,
      subtitleEn: input.subtitleEn,
      benefitKind: input.benefitKind,
      benefitLabelAr: input.benefitLabelAr,
      benefitLabelEn: input.benefitLabelEn,
      redemptionMode: input.redemptionMode,
      sharedCode: input.sharedCode?.trim() ? input.sharedCode.trim().toUpperCase() : null,
      eligibilityTier: input.eligibilityTier,
      quotaPeriod: input.quotaPeriod,
      active: true,
    },
    select: { id: true },
  });
  return created;
}

/** يفعّل أو يوقف عرض شريك ضمن نطاق النادي. */
export async function toggleAdminPartnerOfferActive(
  db: Db,
  clubId: string,
  offerId: string,
  active: boolean,
): Promise<boolean> {
  const res = await db.partnerOffer.updateMany({
    where: { id: offerId, partner: { clubId } },
    data: { active },
  });
  return res.count > 0;
}

/** يستورد دفعة أكواد فريدة أحادية الاستخدام من CSV إلى `partner_code_pool` بتخطي المكررات. */
export async function importPartnerOfferCodes(
  db: Db,
  clubId: string,
  offerId: string,
  codes: readonly string[],
): Promise<{ readonly insertedCount: number; readonly totalProvided: number } | null> {
  const offer = await db.partnerOffer.findFirst({
    where: { id: offerId, partner: { clubId } },
    select: { id: true },
  });
  if (offer === null) {
    return null;
  }
  if (codes.length === 0) {
    return { insertedCount: 0, totalProvided: 0 };
  }
  const result = await db.partnerCodePool.createMany({
    data: codes.map((code) => ({ offerId: offer.id, code })),
    skipDuplicates: true,
  });
  return { insertedCount: result.count, totalProvided: codes.length };
}
