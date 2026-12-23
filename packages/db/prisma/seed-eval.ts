/**
 * بذر بيانات تقييم مؤقتة (عملاء + طلبات مدفوعة ومعلقة + محافظ + 6 شركاء سعوديين بعروض وأكواد ومبيعات GMV).
 * محمية بالكامل: ترفض العمل إذا كان `SITE_INDEXABLE=true` أو بدون `SEED_DEMO_DATA=yes`.
 * قابلة للحذف النظيف بالكامل قبل الإطلاق عبر: `pnpm db:seed:eval:clean`.
 */
import { createHash, randomBytes } from "node:crypto";
import { parseBuyer, type RequestLocale } from "@masar/domain";
import { createDb, type Db } from "../src/client";
import { createOrder, markOrderPaid } from "../src/commerce";
import { creditWalletLedger } from "../src/wallet/ledger";
import {
  EVAL_CUSTOMERS,
  EVAL_PARTNERS,
  EVAL_PROVIDER,
  type EvalCustomerSpec,
  type EvalPartnerSpec,
} from "./eval-fixtures";

const MS_PER_DAY = 86_400_000;
const PUBLIC_TOKEN_BYTES = 32;
const MAX_PENDING_ORDERS = 10;
const LOCALE: RequestLocale = "ar";
const CODE_PAD = 3;
const SLUG_TAG_START = 5;
const SLUG_TAG_END = 9;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function daysFromNow(base: Date, deltaDays: number): Date {
  return new Date(base.getTime() + deltaDays * MS_PER_DAY);
}

/** دفع تجريبي بلا إيصال: لا رسالة إلى جوال تجريبي. */
async function payEvalOrder(
  db: Db,
  orderId: string,
  spec: EvalCustomerSpec,
  amountMinor: number,
  now: Date,
): Promise<void> {
  const providerPaymentId = `EVAL-PAY-00${String(spec.index)}`;
  const paid = await markOrderPaid(db, {
    orderId,
    payment: { provider: EVAL_PROVIDER, providerPaymentId, amountMinor, currency: "SAR" },
    actor: "system",
    now,
    withoutReceipt: true,
  });
  if (!paid.ok) throw new Error(`markOrderPaid eval ${spec.mobile}: ${paid.error.reason}`);
}

async function createEvalOrderAndCustomer(
  db: Db,
  clubId: string,
  spec: EvalCustomerSpec,
  now: Date,
): Promise<string> {
  const buyer = parseBuyer({ name: spec.name, mobile: spec.mobile });
  if (!buyer.ok) throw new Error(`Invalid eval buyer ${spec.mobile}`);
  const activeVersion = await db.productVersion.findFirst({
    where: {
      product: { clubId, slug: spec.planSlug, status: "active" },
      validFrom: { lte: now },
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    orderBy: { validFrom: "desc" },
    select: { priceMinor: true },
  });
  const quotedMinor = activeVersion?.priceMinor ?? spec.priceMinor;
  const orderTime = daysFromNow(now, -spec.daysAgo);
  const idemp = `00000000-0000-4000-8000-00000009900${String(spec.index)}`;
  const orderRes = await createOrder(db, {
    planSlug: spec.planSlug,
    addonSlugs: [],
    couponCode: null,
    buyer: buyer.value,
    locale: LOCALE,
    idempotencyKey: idemp,
    publicToken: randomBytes(PUBLIC_TOKEN_BYTES).toString("base64url"),
    quotedTotalMinor: quotedMinor,
    maxPendingOrders: MAX_PENDING_ORDERS,
    now,
  });
  if (!orderRes.ok) throw new Error(`createOrder eval ${spec.mobile}: ${orderRes.error.reason}`);
  if (spec.paid) await payEvalOrder(db, orderRes.value.orderId, spec, quotedMinor, now);
  if (spec.daysAgo > 0) {
    await db.order.update({
      where: { id: orderRes.value.orderId },
      data: { createdAt: orderTime, ...(spec.paid ? { paidAt: orderTime } : {}) },
    });
  }
  const created = await db.customer.findFirst({
    where: { clubId, phoneE164: spec.phoneE164 },
    select: { id: true },
  });
  if (created === null) throw new Error(`Customer missing after createOrder: ${spec.mobile}`);
  return created.id;
}

async function seedEvalCustomer(
  db: Db,
  clubId: string,
  spec: EvalCustomerSpec,
  now: Date,
): Promise<string> {
  const existing = await db.customer.findFirst({
    where: { clubId, phoneE164: spec.phoneE164 },
    select: { id: true },
  });
  const customerId = existing?.id ?? (await createEvalOrderAndCustomer(db, clubId, spec, now));
  if (spec.expireSoonDays !== undefined) {
    await db.membership.updateMany({
      where: { clubId, customerId, status: "active" },
      data: { endsOn: daysFromNow(now, spec.expireSoonDays) },
    });
  }
  if (spec.walletBalanceMinor > 0 || spec.walletBonusMinor > 0) {
    await creditWalletLedger(db, {
      clubId,
      customerId,
      entryKind: "topup_settled",
      amountMinor: spec.walletBalanceMinor,
      bonusAmountMinor: spec.walletBonusMinor,
      idempotencyKey: `eval-wallet-topup-${String(spec.index)}`,
      referenceType: EVAL_PROVIDER,
      referenceId: `eval-${String(spec.index)}`,
      note: "شحن محفظة تجريبي للتقييم",
    });
  }
  return customerId;
}

async function seedPartnerPoolAndRedemptions(
  db: Db,
  offerId: string,
  spec: EvalPartnerSpec,
  customerIds: readonly string[],
  now: Date,
): Promise<void> {
  const prefix = spec.offer.uniqueCodePrefix;
  const count = spec.offer.uniqueCodeCount;
  if (prefix !== undefined && count !== undefined) {
    const codes = Array.from({ length: count }, (_, i) => ({
      offerId,
      code: `${prefix}${String(i + 1).padStart(CODE_PAD, "0")}`,
    }));
    await db.partnerCodePool.createMany({ data: codes, skipDuplicates: true });
  }
  const bills = spec.offer.sampleRedeemedBillsMinor ?? [];
  const tag = spec.slug.slice(SLUG_TAG_START, SLUG_TAG_END).toUpperCase();
  for (let i = 0; i < bills.length; i += 1) {
    const custId = customerIds[i % customerIds.length];
    const bill = bills[i];
    if (custId === undefined || bill === undefined) continue;
    const periodKey = `eval-2026-${String(i + 1)}`;
    await db.partnerRedemption.upsert({
      where: { offerId_customerId_periodKey: { offerId, customerId: custId, periodKey } },
      update: {},
      create: {
        offerId,
        customerId: custId,
        periodKey,
        codeIssued: `EVAL-QR-${tag}-${String(i + 1)}`,
        reportedOrderMinor: bill,
        status: "redeemed",
        claimedAt: daysFromNow(now, -(i + 1)),
        redeemedAt: daysFromNow(now, -(i + 1)),
      },
    });
  }
}

async function seedEvalPartner(
  db: Db,
  clubId: string,
  spec: EvalPartnerSpec,
  customerIds: readonly string[],
  now: Date,
): Promise<void> {
  const partner = await db.partner.upsert({
    where: { clubId_slug: { clubId, slug: spec.slug } },
    update: {},
    create: {
      clubId,
      slug: spec.slug,
      nameAr: spec.nameAr,
      nameEn: spec.nameEn,
      category: spec.category,
      cityAr: spec.cityAr,
      cityEn: spec.cityEn,
      commissionBps: spec.commissionBps,
      portalPinDigest: sha256Hex(spec.portalPin),
      active: true,
    },
    select: { id: true },
  });
  let offer = await db.partnerOffer.findFirst({
    where: { partnerId: partner.id },
    select: { id: true },
  });
  offer ??= await db.partnerOffer.create({
    data: {
      partnerId: partner.id,
      titleAr: spec.offer.titleAr,
      titleEn: spec.offer.titleEn,
      subtitleAr: spec.offer.subtitleAr,
      subtitleEn: spec.offer.subtitleEn,
      benefitKind: spec.offer.benefitKind,
      benefitLabelAr: spec.offer.benefitLabelAr,
      benefitLabelEn: spec.offer.benefitLabelEn,
      redemptionMode: spec.offer.redemptionMode,
      sharedCode: spec.offer.sharedCode ?? null,
      eligibilityTier: spec.offer.eligibilityTier,
      quotaPeriod: spec.offer.quotaPeriod,
      active: true,
    },
    select: { id: true },
  });
  await seedPartnerPoolAndRedemptions(db, offer.id, spec, customerIds, now);
}

async function main() {
  if (process.env.SITE_INDEXABLE === "true") {
    throw new Error("Refusing to seed evaluation data on an indexable production site.");
  }
  if (process.env.SEED_DEMO_DATA !== "yes") {
    throw new Error("Refusing to seed evaluation data without SEED_DEMO_DATA=yes.");
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required.");
  const db = createDb(url);
  try {
    const club = await db.club.findFirst({ select: { id: true } });
    if (club === null) throw new Error("No club found. Run seed:demo first.");
    const now = new Date();
    const customerIds: string[] = [];
    for (const c of EVAL_CUSTOMERS) {
      customerIds.push(await seedEvalCustomer(db, club.id, c, now));
    }
    for (const p of EVAL_PARTNERS) {
      await seedEvalPartner(db, club.id, p, customerIds, now);
    }
    process.stdout.write(
      `Seeded evaluation data: ${String(EVAL_CUSTOMERS.length)} customers/orders/wallets + ${String(EVAL_PARTNERS.length)} Saudi partners/offers/GMV.\n`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
