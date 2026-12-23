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
import { inTransaction, type Tx } from "../commerce/transaction";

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
  tx: Tx,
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

interface LockedOfferRow {
  readonly id: string;
  readonly active: boolean;
  readonly redemption_mode: string;
  readonly shared_code: string | null;
  readonly max_redemptions: number | null;
}

/**
 * يقفل صف العرض `FOR UPDATE`: نقطة التسلسل لكل مطالبات العرض الواحد، فالعدّ ثم الإدراج بعدها لا
 * يتداخل مع مطالبة متزامنة. ترتيب الأقفال ثابت: العرض ثم كود المخزون. `active` للعرض وشريكه معًا:
 * شريك موقوف لا يصدر عنه كود ولو بقي عرضه مفعّلًا (EA-020).
 */
async function lockOffer(tx: Tx, offerId: string): Promise<LockedOfferRow | null> {
  const rows = await tx.$queryRaw<LockedOfferRow[]>`
    SELECT o.id::text AS id, (o.active AND p.active) AS active, o.redemption_mode, o.shared_code,
      o.max_redemptions
    FROM partner_offers o JOIN partners p ON p.id = o.partner_id
    WHERE o.id = ${offerId}::uuid FOR UPDATE OF o`;
  return rows[0] ?? null;
}

/** هل بلغ العرض سقفه الكلي (`max_redemptions`)؟ يُستدعى والعرض مقفل. `null` = بلا سقف. */
async function capReached(tx: Tx, offer: LockedOfferRow): Promise<boolean> {
  if (offer.max_redemptions === null) {
    return false;
  }
  const issued = await tx.partnerRedemption.count({ where: { offerId: offer.id } });
  return issued >= offer.max_redemptions;
}

async function findExistingClaim(tx: Tx, input: ClaimPartnerOfferInput) {
  return tx.partnerRedemption.findUnique({
    where: {
      offerId_customerId_periodKey: {
        offerId: input.offerId,
        customerId: input.customerId,
        periodKey: input.periodKey,
      },
    },
    select: { id: true, codeIssued: true },
  });
}

/** الكود الصادر بحسب طريقة الاستفادة؛ `exhausted` حين يفرغ مخزون الأكواد الفريدة. */
async function issueCode(
  tx: Tx,
  offer: LockedOfferRow,
  customerId: string,
  now: Date,
): Promise<{ readonly exhausted: boolean; readonly code: string | null }> {
  if (offer.redemption_mode === "shared_code") {
    return { exhausted: false, code: offer.shared_code };
  }
  if (offer.redemption_mode !== "unique_code") {
    return { exhausted: false, code: null };
  }
  const code = await pickUniqueCode(tx, offer.id, customerId, now);
  return { exhausted: code === null, code };
}

/**
 * يستخرج كودًا فريدًا (`FOR UPDATE SKIP LOCKED`) أو قسيمة QR آمنة للعضو. العرض يُقفل أولًا، فيُفرض
 * السقف الكلي `max_redemptions` تحت التزامن، ويبقى سقف العضو في الفترة
 * (`UNIQUE(offer_id, customer_id, period_key)`): إعادة الطلب ترجع الاستفادة القائمة ولا تُعدّ.
 */
export async function claimPartnerOffer(
  db: Db,
  input: ClaimPartnerOfferInput,
): Promise<Result<ClaimedPartnerPerk, DomainError>> {
  const now = input.now ?? new Date();
  return inTransaction<ClaimedPartnerPerk>(db, async (tx) => {
    const offer = await lockOffer(tx, input.offerId);
    const existing = await findExistingClaim(tx, input);
    if (existing !== null) {
      const { id: redemptionId, codeIssued } = existing;
      return ok({ redemptionId, codeIssued, qrToken: null, replayed: true });
    }
    if (offer?.active !== true) {
      return err(new DomainError("not_found", "partner_offer.unavailable"));
    }
    if (await capReached(tx, offer)) {
      return err(new DomainError("conflict", "partner_offer.redemptions_exhausted"));
    }
    const issued = await issueCode(tx, offer, input.customerId, now);
    if (issued.exhausted) {
      return err(new DomainError("conflict", "partner_offer.codes_exhausted"));
    }
    const qrToken =
      offer.redemption_mode === "qr_voucher"
        ? `MASAR-PERK-${randomBytes(QR_TOKEN_BYTES).toString("base64url")}`
        : null;
    const created = await tx.partnerRedemption.create({
      data: {
        offerId: offer.id,
        customerId: input.customerId,
        periodKey: input.periodKey,
        codeIssued: issued.code,
        qrTokenDigest: qrToken === null ? null : sha256Hex(qrToken),
        status: "claimed",
        claimedAt: now,
      },
      select: { id: true },
    });
    return ok({ redemptionId: created.id, codeIssued: issued.code, qrToken, replayed: false });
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
