import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  activateScheduledMemberships,
  createDb,
  createOrder,
  loadMembershipStandings,
  markOrderPaid,
  type Db,
} from "./index";
import { createPlan, createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import {
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { legacyRenewal } from "./test-support/legacy-renewal";
import { resetCommerceTables } from "./test-support/reset-database";

/** الأيام المدفوعة لا تضيع باسترداد تجديد، والمال المعكوس له نهاية (القرار 143، المراجعة الثانية). */
const PRICE = 90_000;
/** سنة من 16 يونيو 2026 إلى 16 يونيو 2027 (حدّ غير مشمول) بتوقيت الرياض. */
const ANNUAL_PAID = new Date("2026-06-15T21:30:00Z");
/** بقي 345 يومًا. */
const RENEWED = new Date("2026-07-06T09:00:00Z");
const NEXT = new Date("2026-07-26T09:00:00Z");

let db: Db;
let clubId: string;
let annual: TestProduct;
let month: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  annual = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 });
  month = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE audit_logs, memberships, payment_incidents, order_discounts, order_items, orders,
      customers CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

interface Bought {
  readonly id: string;
  readonly orderId: string;
  readonly customerId: string;
  /** إعادة إشعار الدفعة نفسها. */
  readonly replay: () => Promise<unknown>;
}

async function reverse(orderId: string): Promise<void> {
  await db.paymentIncident.create({
    data: { clubId, orderId, kind: "provider_reversed", data: {}, openedAt: RENEWED },
  });
}

async function buy(plan: TestProduct, now: Date, reversed = false): Promise<Bought> {
  const input = orderInput(plan.slug, PRICE, { now, buyer: testBuyer(testPhone(1)) });
  const { orderId } = unwrap(await createOrder(db, input));
  if (reversed) {
    await reverse(orderId);
  }
  const payment = {
    provider: "test_pay",
    providerPaymentId: randomUUID(),
    amountMinor: PRICE,
    currency: "SAR",
  };
  const replay = () => markOrderPaid(db, { orderId, payment, actor: "provider", now });
  const id = unwrap(await replay()).membershipId ?? "";
  const { customerId } = await db.membership.findUniqueOrThrow({ where: { id } });
  return { id, orderId, customerId, replay };
}

async function setOrder({ orderId }: Bought, status: "refunded" | "partially_refunded") {
  await db.$executeRaw`
    UPDATE orders SET status = ${status}::order_status, refunded_at = CASE WHEN ${status} = 'refunded' THEN now() END
    WHERE id = ${orderId}::uuid`;
}

/** الساري اليوم: أشهره المدفوعة (منها مزايا «السنوي») ونهايته. */
async function current({ customerId }: Bought, now: Date) {
  const entries = await loadMembershipStandings(db, customerId, now);
  return entries
    .filter(({ standing }) => standing.status === "active")
    .map(({ record, standing }) => [record.paidMonths, standing.endsOn]);
}

async function stored(id: string) {
  const rows = await db.$queryRaw<{ row: string }[]>`
    SELECT concat_ws(' ', status, starts_on, ends_on, carried_days, closed_on) AS row
    FROM memberships WHERE id = ${id}::uuid`;
  return rows[0]?.row;
}

const plain = (text: string) => {
  const [year = 0, monthOf = 0, day = 0] = text.split("-").map(Number);
  return expect.objectContaining({ year, month: monthOf, day }) as unknown;
};

describe("استرداد تجديد بعد أن أغلق السابق", () => {
  it("سنوي بقي له 345 يومًا وتجديد شهري استُرد: السنوي يعود، ومزاياه، ويرحّل أيامه", async () => {
    const first = await buy(annual, ANNUAL_PAID);
    const renewal = await buy(month, RENEWED);
    expect(await stored(renewal.id)).toBe("active 2026-07-06 2027-07-17 345");
    await setOrder(renewal, "refunded");
    await renewal.replay();
    expect(await current(first, NEXT)).toEqual([[12, plain("2027-06-16")]]);
    const next = await buy(month, NEXT);
    // 16 يونيو 2027 ناقص 26 يوليو 2026 = 325 يومًا
    expect(await stored(next.id)).toBe("active 2026-07-26 2027-07-17 325");
    expect(await stored(first.id)).toBe("expired 2026-06-16 2027-06-16 0 2026-07-26");
    await renewal.replay();
    expect(await current(first, NEXT)).toEqual([[1, plain("2027-07-17")]]);
    await setOrder(next, "refunded");
    expect(await current(first, NEXT)).toEqual([[12, plain("2027-06-16")]]);
  });

  it("استرداد جزئي: لا يوم يُنزع ولا يُعاد فتح السابق", async () => {
    await buy(annual, ANNUAL_PAID);
    const renewal = await buy(month, RENEWED);
    await setOrder(renewal, "partially_refunded");
    expect(await current(renewal, NEXT)).toEqual([[1, plain("2027-07-17")]]);
  });

  it("أ ← ب ← ج واستُرد ب: ج يبقى بأيامه، وأ لا يُحسب مرتين", async () => {
    await buy(annual, ANNUAL_PAID);
    const second = await buy(month, RENEWED);
    const third = await buy(month, NEXT);
    const before = await stored(third.id);
    await setOrder(second, "refunded");
    expect(await stored(third.id)).toBe(before);
    expect(await current(third, NEXT)).toHaveLength(1);
    expect(await current(third, NEXT)).toMatchObject([[1, expect.anything()]]);
  });
});

describe("دفعة معكوسة", () => {
  it("عالق معكوس: يُقرأ ساريًا مدة واحدة من نهاية السابق، ثم ينتهي ولو بقيت الحادثة مفتوحة", async () => {
    const first = await buy(month, ANNUAL_PAID);
    const stuck = await legacyRenewal(db, () => buy(month, RENEWED));
    await reverse(stuck.orderId);
    const window = [[1, plain("2026-08-16")]];
    expect(await current(first, new Date("2026-07-15T21:00:00Z"))).toEqual(window);
    expect(await current(first, new Date("2026-08-15T20:59:59Z"))).toEqual(window);
    expect(await current(first, new Date("2026-08-15T21:00:00Z"))).toEqual([]);
    expect(await current(first, new Date("2029-08-15T21:00:00Z"))).toEqual([]);
    expect((await activateScheduledMemberships(db, { now: NEXT })).activated).toBe(0);
  });

  it("الحادثة على طلب التجديد نفسه قبل تسويته: لا يُغلق السابق ولا تُكتب تواريخ", async () => {
    const first = await buy(annual, ANNUAL_PAID);
    const renewal = await buy(month, RENEWED, true);
    expect(await stored(renewal.id)).toBe("scheduled 0");
    expect(await stored(first.id)).toBe("active 2026-06-16 2027-06-16 0");
    const audit = await db.auditLog.findFirstOrThrow({ where: { entityId: renewal.id } });
    expect(audit.data).toMatchObject({ reason: "payment_reversal_open" });
  });
});
