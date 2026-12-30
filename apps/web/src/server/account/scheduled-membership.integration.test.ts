import { randomUUID } from "node:crypto";
import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createPlan,
  createTestClub,
  legacyRenewal,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * EA-046: من جدّد قبل القرار 143 وبقي تجديده مجدولًا لا يفقد حقه يوم النهاية ولو لم يعمل عامل التفعيل قط. يغطي صفحة
 * الحساب (ومنها بطاقة QR) وأهلية مزايا المتجر، وهما ما يقرؤه العميل على الموقع.
 */
const PRICE = 90_000;
const PHONE = testPhone(1);
/** الأول من 16 يونيو 2026 إلى 16 يونيو 2027 (حدّ غير مشمول) بتوقيت الرياض. */
const FIRST_PAID = new Date("2026-06-15T21:30:00Z");
const RENEWED = new Date("2027-06-01T09:00:00Z");
const BEFORE_END = new Date("2027-06-15T20:59:59.999Z");
const AT_END = new Date("2027-06-15T21:00:00Z");

let db: Db;
let clubId = "";

vi.mock("@/server/wallet/topup-open", () => ({ walletTopupOpen: () => false }));
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { loadMemberSnapshot } = await import("./lookup");
const { loadMemberEligibilityFlags } = await import("@/server/store/eligibility");
const { loadEmpirePulse } = await import("@/server/admin/overview/empire-pulse");

async function buy(plan: TestProduct, now: Date, phone = PHONE): Promise<string> {
  const input = orderInput(plan.slug, PRICE, { now, buyer: testBuyer(phone) });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test_pay",
    providerPaymentId: randomUUID(),
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
  return (await db.order.findUniqueOrThrow({ where: { id: orderId } })).customerId;
}

let customerId = "";
let annual: TestProduct;
let quarter: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  annual = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 });
  quarter = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 });
  customerId = await buy(annual, FIRST_PAID);
  await legacyRenewal(db, () => buy(quarter, RENEWED));
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const account = async (now: Date) => (await loadMemberSnapshot(PHONE, "ar", now))?.membership;

describe("تجديد مجدول بلا عامل تفعيل", () => {
  it("صفحة الحساب: الساري الحالي يبقى ظاهرًا بعد التجديد حتى آخر لحظة", async () => {
    expect(await account(RENEWED)).toMatchObject({
      status: "active",
      startsOn: "2026-06-16",
      lastDay: "2027-06-15",
      daysRemaining: 15,
      hasPending: true,
    });
    expect(await account(BEFORE_END)).toMatchObject({ lastDay: "2027-06-15", daysRemaining: 1 });
  });

  it("صفحة الحساب: التجديد ساري بمدته كاملة من منتصف ليل الرياض", async () => {
    expect(await account(AT_END)).toMatchObject({
      status: "active",
      startsOn: "2027-06-16",
      lastDay: "2027-09-15",
      daysRemaining: 92,
      hasPending: false,
    });
  });

  it("أهلية المتجر: لا انقطاع عند الانتقال، والسنوية تتبع الاشتراك الساري وحده", async () => {
    const flags = (now: Date) => loadMemberEligibilityFlags(db, customerId, now);
    expect(await flags(BEFORE_END)).toMatchObject({ hasActiveClub: true, hasAnnualClub: true });
    expect(await flags(AT_END)).toMatchObject({ hasActiveClub: true, hasAnnualClub: false });
    expect(await flags(new Date("2027-06-20T09:00:00Z"))).toMatchObject({ hasActiveClub: true });
  });

  it("رادار التجديد في اللوحة يتبع منتصف ليل الرياض كبقية القراءات", async () => {
    const expiring = async (now: Date) => (await loadEmpirePulse(clubId, now)).expiringClub;
    expect(await expiring(BEFORE_END)).toBe(1);
    expect(await expiring(AT_END)).toBe(0);
  });

  it("أهلية المتجر: ساريان متراكبان في بيانات قديمة، والأفضل يحكم لا الأسبق دفعًا", async () => {
    const other = testPhone(2);
    const overlapped = await buy(quarter, RENEWED, other);
    // لا طريق في الكود يصنع تراكبًا: يُكتب مباشرة كما قد يوجد في بيانات قديمة
    await legacyRenewal(db, () => buy(annual, RENEWED, other));
    await db.$executeRaw`
      UPDATE memberships SET status = 'active', starts_on = '2027-06-01', ends_on = '2028-06-01'
      WHERE customer_id = ${overlapped}::uuid AND status = 'scheduled'`;
    expect(await loadMemberEligibilityFlags(db, overlapped, RENEWED)).toMatchObject({
      hasActiveClub: true,
      hasAnnualClub: true,
    });
  });

  it("بعد كتابة الاشتراكين منتهيين تظهر النهاية بلا أيام ولا أهلية", async () => {
    await db.$executeRaw`
      UPDATE memberships SET status = 'expired',
        starts_on = coalesce(starts_on, '2027-06-16'::date),
        ends_on = coalesce(ends_on, '2027-09-16'::date)`;
    const later = new Date("2027-10-01T09:00:00Z");
    expect(await account(later)).toMatchObject({ status: "expired", daysRemaining: 0 });
    expect((await loadMemberEligibilityFlags(db, customerId, later)).hasActiveClub).toBe(false);
  });
});
