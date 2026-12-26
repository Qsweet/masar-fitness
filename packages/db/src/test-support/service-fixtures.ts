/**
 * مساعدات اختبارات الخدمات (القرار 173): منتج خدمة بباقته، ومدرب بساعاته، وموعد. كل الأرقام قيم اختبار،
 * لا أسعار المالك ولا باقاته.
 */
import { randomUUID } from "node:crypto";
import type { ServiceOfferTerms, VerifiedPayment } from "@masar/domain";
import type { Db } from "../client";
import { createOrder, markOrderPaid } from "../commerce";
import { attachServiceOffer } from "../services/offers";
import { createServiceSlot, saveServiceCoach, setCoachWeeklyHours } from "../services";
import { TEST_VALID_FROM, type TestProduct } from "./commerce-constants";
import { orderInput, testBuyer, unwrap } from "./commerce-orders";

const SLUG_SUFFIX_LENGTH = 8;
export const TEST_STAFF_ACTOR = "staff:00000000-0000-7000-8000-000000000001" as const;
const MINUTES_PER_DAY = 1440;
const DAYS_PER_WEEK = 7;
const MS_PER_MINUTE = 60_000;

/** منتج خدمة فعّال بنسخة سارية وباقتها. */
export async function createServiceProduct(
  db: Db,
  clubId: string,
  priceMinor: number,
  terms: ServiceOfferTerms,
): Promise<TestProduct> {
  const product = await db.product.create({
    data: {
      clubId,
      kind: "service",
      slug: `ct-service-${randomUUID().replaceAll("-", "").slice(0, SLUG_SUFFIX_LENGTH)}`,
      status: "active",
      nameAr: "خدمة اختبار",
      nameEn: "Test service",
      summaryAr: "وصف",
      summaryEn: "Summary",
      versions: { create: { priceMinor, validFrom: TEST_VALID_FROM } },
    },
    include: { versions: true },
  });
  const versionId = product.versions[0]?.id ?? "";
  unwrap(await db.$transaction((tx) => attachServiceOffer(tx, versionId, terms)));
  return {
    productId: product.id,
    slug: product.slug,
    versionId,
    kind: "service",
    priceMinor,
    durationMonths: null,
    bonusMonths: 0,
  };
}

export interface PaidService {
  readonly orderId: string;
  readonly entitlementId: string;
  readonly customerId: string;
}

/** طلب خدمة معلّق لجوال، عبر `createOrder` نفسها بإذن مسار الخدمات. */
export async function placeServiceOrder(
  db: Db,
  service: TestProduct,
  mobile: string,
  now: Date,
): Promise<string> {
  const input = orderInput(service.slug, service.priceMinor, {
    allowService: true,
    buyer: testBuyer(mobile),
    now,
  });
  return unwrap(await createOrder(db, input)).orderId;
}

export function servicePayment(amountMinor: number): VerifiedPayment {
  return { provider: "test_pay", providerPaymentId: randomUUID(), amountMinor, currency: "SAR" };
}

/** طلب خدمة مدفوع وحقّه المفعَّل. */
export async function buyService(
  db: Db,
  service: TestProduct,
  mobile: string,
  paidAt: Date,
): Promise<PaidService> {
  const orderId = await placeServiceOrder(db, service, mobile, paidAt);
  const payment = servicePayment(service.priceMinor);
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: paidAt }));
  const entitlement = await db.serviceEntitlement.findUniqueOrThrow({ where: { orderId } });
  return { orderId, entitlementId: entitlement.id, customerId: entitlement.customerId };
}

/** مدرب مفعّل متاح كل يوم طوال اليوم. */
export async function createTestCoach(
  db: Db,
  clubId: string,
  category: ServiceOfferTerms["category"],
  now: Date,
): Promise<string> {
  const { coachId } = unwrap(
    await saveServiceCoach(db, {
      clubId,
      crmUserId: null,
      name: { ar: "مدرب اختبار", en: "Test coach" },
      category,
      active: true,
      actor: TEST_STAFF_ACTOR,
      now,
    }),
  );
  const windows = Array.from({ length: DAYS_PER_WEEK }, (_, weekday) => ({
    weekday,
    startMinute: 0,
    endMinute: MINUTES_PER_DAY,
  }));
  unwrap(await setCoachWeeklyHours(db, { clubId, coachId, windows, actor: TEST_STAFF_ACTOR, now }));
  return coachId;
}

export interface TestSlotInput {
  readonly clubId: string;
  readonly coachId: string;
  readonly startsAt: Date;
  readonly minutes?: number;
  readonly capacity?: number;
  readonly now: Date;
}

const DEFAULT_SLOT_MINUTES = 60;

export async function createTestSlot(db: Db, input: TestSlotInput): Promise<string> {
  const minutes = input.minutes ?? DEFAULT_SLOT_MINUTES;
  const created = await createServiceSlot(db, {
    clubId: input.clubId,
    coachId: input.coachId,
    startsAt: input.startsAt,
    endsAt: new Date(input.startsAt.getTime() + minutes * MS_PER_MINUTE),
    capacity: input.capacity ?? 1,
    actor: TEST_STAFF_ACTOR,
    now: input.now,
  });
  return unwrap(created).slotId;
}
