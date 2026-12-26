import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createDigitalProgram,
  createPass,
  createPlan,
  createTestClub,
  createTestStaff,
  orderInput,
  resetCommerceTables,
  TEST_NOW,
  TEST_PROVIDER,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * أهلية يلا ستارت ومؤشرها على قاعدة حقيقية (A-06، DB-06): الطلب الرقمي المفعَّل حالته `fulfilled`،
 * فالبحث عن `paid` وحدها كان يرفض كل مشترك دافع ويعدّ المؤشر صفرًا.
 */
const PRICE = 49_900;
const ACCESS_DAYS = 42;
const MS_PER_DAY = 86_400_000;
const TERMS = "test-terms";
const NEAR_END = new Date(TEST_NOW.getTime() + (ACCESS_DAYS - 10) * MS_PER_DAY);
const AFTER_END = new Date(TEST_NOW.getTime() + (ACCESS_DAYS + 1) * MS_PER_DAY);

let db: Db;
let clubId = "";
let program: TestProduct;
let phoneIndex = 100;

vi.mock("@/server/db", () => ({ getDb: () => db }));

const { loadEmpirePulse } = await import("@/server/admin/overview/empire-pulse");
const { loadMemberEligibilityFlags } = await import("./eligibility");

interface Buyer {
  readonly orderId: string;
  readonly customerId: string;
}

async function buy(pay: boolean): Promise<Buyer> {
  phoneIndex += 1;
  const input = orderInput(program.slug, PRICE, {
    buyer: testBuyer(testPhone(phoneIndex)),
    digital: {
      versionId: program.versionId,
      email: "subscriber@example.test",
      termsVersion: TERMS,
    },
  });
  const created = unwrap(await createOrder(db, input));
  const order = await db.order.findUniqueOrThrow({ where: { id: created.orderId } });
  if (pay) {
    const payment = {
      provider: TEST_PROVIDER,
      providerPaymentId: `tp_${order.id}`,
      amountMinor: order.totalMinor,
      currency: order.currency,
    };
    unwrap(
      await markOrderPaid(db, { orderId: order.id, payment, actor: "provider", now: TEST_NOW }),
    );
  }
  return { orderId: order.id, customerId: order.customerId };
}

let subscriber: Buyer;
let unpaid: Buyer;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
  const reviewer = await createTestStaff(db, clubId, { role: "owner" });
  program = await createDigitalProgram(db, clubId, { priceMinor: PRICE });
  await db.digitalOffer.create({
    data: {
      versionId: program.versionId,
      accessDays: ACCESS_DAYS,
      termsVersion: TERMS,
      content: { sessions: [] },
      approvedAt: TEST_NOW,
      approvedById: reviewer.id,
    },
  });
  subscriber = await buy(true);
  unpaid = await buy(false);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("loadMemberEligibilityFlags: اشتراك يلا ستارت", () => {
  it("المشترك الدافع (طلبه fulfilled) مؤهل طوال مدة الوصول", async () => {
    const order = await db.order.findUniqueOrThrow({ where: { id: subscriber.orderId } });
    expect(order.status).toBe("fulfilled");
    const flags = await loadMemberEligibilityFlags(db, subscriber.customerId, NEAR_END);
    expect(flags).toEqual({ hasActiveClub: false, hasActiveAzm: true, hasAnnualClub: false });
  });

  it("بعد انتهاء مدة الوصول غير مؤهل", async () => {
    const flags = await loadMemberEligibilityFlags(db, subscriber.customerId, AFTER_END);
    expect(flags.hasActiveAzm).toBe(false);
  });

  it("طلب لم يُدفع (لم يُمنح، expiresAt فارغ) غير مؤهل", async () => {
    const flags = await loadMemberEligibilityFlags(db, unpaid.customerId, TEST_NOW);
    expect(flags.hasActiveAzm).toBe(false);
  });
});

describe("loadMemberEligibilityFlags: عضوية النادي", () => {
  async function buyClub(product: TestProduct, priceMinor: number, now: Date) {
    phoneIndex += 1;
    const buyer = testBuyer(testPhone(phoneIndex));
    const input = orderInput(product.slug, priceMinor, { buyer, now });
    const { orderId } = unwrap(await createOrder(db, input));
    const payment = {
      provider: TEST_PROVIDER,
      providerPaymentId: `tp_${orderId}`,
      amountMinor: priceMinor,
      currency: "SAR",
    };
    unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
    return db.order.findUniqueOrThrow({ where: { id: orderId } });
  }

  it("تذكرة يوم أو أسبوع سارية ليست عضوية لمزايا الشركاء، وباقة الأشهر عضوية (القرار 174)", async () => {
    const club = await createTestClub(db);
    const passes = [
      await createPass(db, club, { priceMinor: 11_500, durationDays: 1 }),
      await createPass(db, club, { priceMinor: 22_700, durationDays: 7 }),
    ];
    for (const pass of passes) {
      const order = await buyClub(pass, pass === passes[0] ? 11_500 : 22_700, TEST_NOW);
      const membership = await db.membership.findFirstOrThrow({ where: { orderId: order.id } });
      expect(membership.status).toBe("active");
      expect(await loadMemberEligibilityFlags(db, order.customerId, TEST_NOW)).toEqual({
        hasActiveClub: false,
        hasActiveAzm: false,
        hasAnnualClub: false,
      });
    }
    const plan = await createPlan(db, club, { priceMinor: 43_000, durationMonths: 1 });
    const member = await buyClub(plan, 43_000, TEST_NOW);
    expect(await loadMemberEligibilityFlags(db, member.customerId, TEST_NOW)).toMatchObject({
      hasActiveClub: true,
      hasAnnualClub: false,
    });
  });
});

describe("loadEmpirePulse: مؤشرات يلا ستارت", () => {
  it("يعدّ المشترك المفعَّل وحده، لا الطلب غير المدفوع", async () => {
    const pulse = await loadEmpirePulse(clubId, TEST_NOW);
    expect(pulse.yallaStartActiveEnrollments).toBe(1);
    expect(pulse.expiringOnline).toBe(0);
    expect(pulse.awaitingPaymentOrders).toBe(1);
  });

  it("رادار التجديد يلتقطه في آخر 14 يومًا، ويسقط بعد الانتهاء", async () => {
    const near = await loadEmpirePulse(clubId, NEAR_END);
    expect(near.yallaStartActiveEnrollments).toBe(1);
    expect(near.expiringOnline).toBe(1);
    expect(near.expiringClub).toBe(0);
    const after = await loadEmpirePulse(clubId, AFTER_END);
    expect(after.yallaStartActiveEnrollments).toBe(0);
    expect(after.expiringOnline).toBe(0);
  });

  it("المعلّق الذي بلغ مهلته لا يُعدّ منتظرًا: العدّ نفسه في الشريط الجانبي وبطاقة المؤشر", async () => {
    const order = await db.order.findUniqueOrThrow({ where: { id: unpaid.orderId } });
    expect(order.status).toBe("pending_payment");
    const pastDeadline = new Date(order.expiresAt.getTime() + 1);
    expect((await loadEmpirePulse(clubId, pastDeadline)).awaitingPaymentOrders).toBe(0);
  });
});
