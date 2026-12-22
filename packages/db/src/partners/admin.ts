import { createHash } from "node:crypto";
import type {
  OfferBenefitKind,
  OfferEligibilityTier,
  OfferQuotaPeriod,
  OfferRedemptionMode,
  PartnerCategory,
} from "@masar/domain";
import type { Db } from "../client";
import type { Prisma } from "../generated/prisma/client";
import type {
  AdminPartnerOfferRow,
  AdminPartnerRow,
  CreateAdminPartnerInput,
  CreateAdminPartnerOfferInput,
} from "./admin-types";

export type {
  AdminPartnerOfferRow,
  AdminPartnerRow,
  CreateAdminPartnerInput,
  CreateAdminPartnerOfferInput,
};

const MAX_ADMIN_PARTNERS = 100;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

interface OfferStats {
  totalClaimsCount: number;
  redeemedCount: number;
  gmvMinor: number;
}

async function aggregateOfferRedemptions(db: Db, clubId: string): Promise<Map<string, OfferStats>> {
  const grouped = await db.partnerRedemption.groupBy({
    by: ["offerId", "status"],
    where: { offer: { partner: { clubId } } },
    _count: { _all: true },
    _sum: { reportedOrderMinor: true },
  });
  const map = new Map<string, OfferStats>();
  for (const row of grouped) {
    const entry = map.get(row.offerId) ?? { totalClaimsCount: 0, redeemedCount: 0, gmvMinor: 0 };
    entry.totalClaimsCount += row._count._all;
    if (row.status === "redeemed") {
      entry.redeemedCount += row._count._all;
      entry.gmvMinor += row._sum.reportedOrderMinor ?? 0;
    }
    map.set(row.offerId, entry);
  }
  return map;
}

/** يقرأ الشركاء وعروضهم ومخزون الأكواد والمبيعات (GMV) عبر تجميعات SQL خفيفة بلا تحميل صفوف كاملة. */
export async function listAdminPartners(db: Db, clubId: string): Promise<AdminPartnerRow[]> {
  const [partners, statsMap] = await Promise.all([
    db.partner.findMany({
      where: { clubId },
      orderBy: [{ active: "desc" }, { createdAt: "desc" }],
      take: MAX_ADMIN_PARTNERS,
      include: {
        offers: {
          orderBy: [{ active: "desc" }, { createdAt: "desc" }],
          include: { _count: { select: { codePool: { where: { claimedAt: null } } } } },
        },
      },
    }),
    aggregateOfferRedemptions(db, clubId),
  ]);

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
      const s = statsMap.get(o.id);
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
        availableCodesCount: o._count.codePool,
        totalClaimsCount: s?.totalClaimsCount ?? 0,
        redeemedCount: s?.redeemedCount ?? 0,
        gmvMinor: s?.gmvMinor ?? 0,
      };
    }),
  }));
}

interface PartnerAuditParams {
  readonly clubId: string;
  readonly actorStaffId: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly action: string;
  readonly fromState?: string;
  readonly toState?: string;
  readonly data?: Prisma.InputJsonValue;
}

async function writePartnerAudit(
  tx: Prisma.TransactionClient,
  p: PartnerAuditParams,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      clubId: p.clubId,
      entityType: p.entityType,
      entityId: p.entityId,
      action: p.action,
      fromState: p.fromState ?? null,
      toState: p.toState ?? null,
      actor: `staff:${p.actorStaffId}`,
      data: p.data ?? {},
      createdAt: new Date(),
    },
  });
}

/** ينشئ شريكًا تجاريًا جديدًا مع تشفير رمز بوابة الشريك وتسجيل ذري في `audit_log`. */
export async function createAdminPartner(
  db: Db,
  input: CreateAdminPartnerInput,
): Promise<{ readonly id: string; readonly slug: string }> {
  const cleanPin = input.portalPin?.trim() ?? "";
  return db.$transaction(async (tx) => {
    const created = await tx.partner.create({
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
    await writePartnerAudit(tx, {
      clubId: input.clubId,
      actorStaffId: input.actorStaffId,
      entityType: "partner",
      entityId: created.id,
      action: "partner.created",
      toState: "active",
      data: {
        slug: created.slug,
        category: input.category,
        commissionBps: input.commissionBps ?? 0,
      },
    });
    return created;
  });
}

/** يفعّل أو يوقف شريكًا ضمن نطاق النادي مع تسجيل ذري في `audit_log`. */
export async function toggleAdminPartnerActive(
  db: Db,
  clubId: string,
  actorStaffId: string,
  partnerId: string,
  active: boolean,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const res = await tx.partner.updateMany({ where: { id: partnerId, clubId }, data: { active } });
    if (res.count === 0) return false;
    await writePartnerAudit(tx, {
      clubId,
      actorStaffId,
      entityType: "partner",
      entityId: partnerId,
      action: "partner.status_changed",
      fromState: active ? "paused" : "active",
      toState: active ? "active" : "paused",
    });
    return true;
  });
}

/** ينشئ عرضًا أو قسيمة جديدة تحت شريك تابع للنادي مع تسجيل ذري في `audit_log`. */
export async function createAdminPartnerOffer(
  db: Db,
  input: CreateAdminPartnerOfferInput,
): Promise<{ readonly id: string } | null> {
  return db.$transaction(async (tx) => {
    const partner = await tx.partner.findFirst({
      where: { id: input.partnerId, clubId: input.clubId },
      select: { id: true },
    });
    if (partner === null) return null;
    const created = await tx.partnerOffer.create({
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
    await writePartnerAudit(tx, {
      clubId: input.clubId,
      actorStaffId: input.actorStaffId,
      entityType: "partner_offer",
      entityId: created.id,
      action: "partner_offer.created",
      toState: "active",
      data: { partnerId: partner.id, redemptionMode: input.redemptionMode },
    });
    return created;
  });
}

/** يفعّل أو يوقف عرض شريك ضمن نطاق النادي مع تسجيل ذري في `audit_log`. */
export async function toggleAdminPartnerOfferActive(
  db: Db,
  clubId: string,
  actorStaffId: string,
  offerId: string,
  active: boolean,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const res = await tx.partnerOffer.updateMany({
      where: { id: offerId, partner: { clubId } },
      data: { active },
    });
    if (res.count === 0) return false;
    await writePartnerAudit(tx, {
      clubId,
      actorStaffId,
      entityType: "partner_offer",
      entityId: offerId,
      action: "partner_offer.status_changed",
      fromState: active ? "paused" : "active",
      toState: active ? "active" : "paused",
    });
    return true;
  });
}

/** يستورد دفعة أكواد فريدة من CSV إلى `partner_code_pool` مع تسجيل العدد فقط في `audit_log`. */
export async function importPartnerOfferCodes(
  db: Db,
  clubId: string,
  actorStaffId: string,
  offerId: string,
  codes: readonly string[],
): Promise<{ readonly insertedCount: number; readonly totalProvided: number } | null> {
  return db.$transaction(async (tx) => {
    const offer = await tx.partnerOffer.findFirst({
      where: { id: offerId, partner: { clubId } },
      select: { id: true },
    });
    if (offer === null) return null;
    if (codes.length === 0) return { insertedCount: 0, totalProvided: 0 };
    const result = await tx.partnerCodePool.createMany({
      data: codes.map((code) => ({ offerId: offer.id, code })),
      skipDuplicates: true,
    });
    await writePartnerAudit(tx, {
      clubId,
      actorStaffId,
      entityType: "partner_offer",
      entityId: offer.id,
      action: "partner_codes.imported",
      data: { insertedCount: result.count, totalProvided: codes.length },
    });
    return { insertedCount: result.count, totalProvided: codes.length };
  });
}
