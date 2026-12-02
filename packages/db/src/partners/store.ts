import { createHash, randomBytes } from "node:crypto";
import {
  DomainError,
  err,
  ok,
  type OfferBenefitKind,
  type OfferEligibilityTier,
  type OfferQuotaPeriod,
  type OfferRedemptionMode,
  type PartnerCategory,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { inTransaction } from "../commerce/transaction";

const QR_TOKEN_BYTES = 24;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export interface ClaimPartnerOfferInput {
  readonly offerId: string;
  readonly customerId: string;
  readonly periodKey: string;
  readonly now?: Date;
}

export interface ClaimedPartnerPerk {
  readonly redemptionId: string;
  readonly codeIssued: string | null;
  readonly qrToken: string | null;
  readonly replayed: boolean;
}

interface PoolCodeRow {
  readonly id: string;
  readonly code: string;
}

async function pickUniqueCode(
  tx: Parameters<Parameters<typeof inTransaction>[1]>[0],
  offerId: string,
  customerId: string,
  now: Date,
): Promise<string | null> {
  const poolRows = await tx.$queryRaw<PoolCodeRow[]>`
    SELECT id, code FROM partner_code_pool
    WHERE offer_id = ${offerId}::uuid AND claimed_at IS NULL
    LIMIT 1 FOR UPDATE SKIP LOCKED`;
  const picked = poolRows[0];
  if (picked === undefined) {
    return null;
  }
  await tx.partnerCodePool.update({
    where: { id: picked.id },
    data: { claimedByCustomerId: customerId, claimedAt: now },
  });
  return picked.code;
}

/**
 * يستخرج كودًا فريدًا (`FOR UPDATE SKIP LOCKED`) أو قسيمة QR آمنة للعضو مع ضمان عدم تجاوز السقف
 * (`UNIQUE(offer_id, customer_id, period_key)`).
 */
export async function claimPartnerOffer(
  db: Db,
  input: ClaimPartnerOfferInput,
): Promise<Result<ClaimedPartnerPerk, DomainError>> {
  const now = input.now ?? new Date();
  return inTransaction<ClaimedPartnerPerk>(db, async (tx) => {
    const existing = await tx.partnerRedemption.findUnique({
      where: {
        offerId_customerId_periodKey: {
          offerId: input.offerId,
          customerId: input.customerId,
          periodKey: input.periodKey,
        },
      },
      select: { id: true, codeIssued: true },
    });
    if (existing !== null) {
      return ok({
        redemptionId: existing.id,
        codeIssued: existing.codeIssued,
        qrToken: null,
        replayed: true,
      });
    }
    const offer = await tx.partnerOffer.findUnique({
      where: { id: input.offerId },
      select: { id: true, active: true, redemptionMode: true, sharedCode: true },
    });
    if (!offer?.active) {
      return err(new DomainError("not_found", "partner_offer.unavailable"));
    }
    let codeIssued: string | null =
      offer.redemptionMode === "shared_code" ? offer.sharedCode : null;
    if (offer.redemptionMode === "unique_code") {
      codeIssued = await pickUniqueCode(tx, offer.id, input.customerId, now);
      if (codeIssued === null) {
        return err(new DomainError("conflict", "partner_offer.codes_exhausted"));
      }
    }
    const qrToken =
      offer.redemptionMode === "qr_voucher"
        ? `MASAR-PERK-${randomBytes(QR_TOKEN_BYTES).toString("base64url")}`
        : null;
    const created = await tx.partnerRedemption.create({
      data: {
        offerId: offer.id,
        customerId: input.customerId,
        periodKey: input.periodKey,
        codeIssued,
        qrTokenDigest: qrToken === null ? null : sha256Hex(qrToken),
        status: "claimed",
        claimedAt: now,
      },
      select: { id: true },
    });
    return ok({ redemptionId: created.id, codeIssued, qrToken, replayed: false });
  });
}

/** يستهلك قسيمة QR الخاصة بالعضو مرة واحدة داخل فرع الشريك ويسجّل قيمة الفاتورة (`GMV`). */
export async function redeemPartnerVoucher(
  db: Db,
  partnerId: string,
  rawQrToken: string,
  reportedOrderMinor: number | null,
  now: Date = new Date(),
): Promise<Result<{ readonly redemptionId: string; readonly offerTitleAr: string }, DomainError>> {
  const digest = sha256Hex(rawQrToken.trim());
  const row = await db.partnerRedemption.findFirst({
    where: { qrTokenDigest: digest, offer: { partnerId } },
    select: { id: true, status: true, offer: { select: { titleAr: true } } },
  });
  if (row === null) {
    return err(new DomainError("not_found", "partner_voucher.not_found"));
  }
  if (row.status !== "claimed") {
    return err(new DomainError("conflict", "partner_voucher.already_used"));
  }
  const updated = await db.partnerRedemption.updateMany({
    where: { id: row.id, status: "claimed" },
    data: { status: "redeemed", reportedOrderMinor, redeemedAt: now },
  });
  if (updated.count !== 1) {
    return err(new DomainError("conflict", "partner_voucher.already_used"));
  }
  return ok({ redemptionId: row.id, offerTitleAr: row.offer.titleAr });
}

export interface PartnerDashboardMetrics {
  readonly totalClaims: number;
  readonly redeemedCount: number;
  readonly reportedGmvMinor: number;
  readonly activeOffersCount: number;
}

/** يقرأ مؤشرات مبيعات وزيارات أعضاء مسار للشريك المحدد فقط (معزول تمامًا بـ partnerId). */
export async function readPartnerDashboardMetrics(
  db: Db,
  partnerId: string,
): Promise<PartnerDashboardMetrics> {
  const [totalClaims, redeemedAgg, activeOffersCount] = await Promise.all([
    db.partnerRedemption.count({ where: { offer: { partnerId } } }),
    db.partnerRedemption.aggregate({
      where: { offer: { partnerId }, status: "redeemed" },
      _count: { id: true },
      _sum: { reportedOrderMinor: true },
    }),
    db.partnerOffer.count({ where: { partnerId, active: true } }),
  ]);
  return {
    totalClaims,
    redeemedCount: redeemedAgg._count.id,
    reportedGmvMinor: redeemedAgg._sum.reportedOrderMinor ?? 0,
    activeOffersCount,
  };
}

export interface ActiveStoreOfferRow {
  readonly id: string;
  readonly partnerNameAr: string;
  readonly partnerNameEn: string;
  readonly cityAr: string;
  readonly cityEn: string;
  readonly category: PartnerCategory;
  readonly titleAr: string;
  readonly titleEn: string;
  readonly subtitleAr: string;
  readonly subtitleEn: string;
  readonly benefitKind: OfferBenefitKind;
  readonly benefitLabelAr: string;
  readonly benefitLabelEn: string;
  readonly redemptionMode: OfferRedemptionMode;
  readonly eligibilityTier: OfferEligibilityTier;
  readonly quotaPeriod: OfferQuotaPeriod;
  readonly sharedCode: string | null;
}

/** يقرأ العروض النشطة لمتجر مسار (`/store`) التابعة لنادٍ محدد. */
export async function listActiveStoreOffers(
  db: Db,
  clubId: string,
  now: Date = new Date(),
): Promise<ActiveStoreOfferRow[]> {
  const rows = await db.partnerOffer.findMany({
    where: {
      active: true,
      startsAt: { lte: now },
      OR: [{ endsAt: null }, { endsAt: { gte: now } }],
      partner: { clubId, active: true },
    },
    orderBy: [{ createdAt: "desc" }],
    include: {
      partner: {
        select: { nameAr: true, nameEn: true, cityAr: true, cityEn: true, category: true },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    partnerNameAr: row.partner.nameAr,
    partnerNameEn: row.partner.nameEn,
    cityAr: row.partner.cityAr,
    cityEn: row.partner.cityEn,
    category: row.partner.category as PartnerCategory,
    titleAr: row.titleAr,
    titleEn: row.titleEn,
    subtitleAr: row.subtitleAr,
    subtitleEn: row.subtitleEn,
    benefitKind: row.benefitKind as OfferBenefitKind,
    benefitLabelAr: row.benefitLabelAr,
    benefitLabelEn: row.benefitLabelEn,
    redemptionMode: row.redemptionMode as OfferRedemptionMode,
    eligibilityTier: row.eligibilityTier as OfferEligibilityTier,
    quotaPeriod: row.quotaPeriod as OfferQuotaPeriod,
    sharedCode: row.sharedCode,
  }));
}
