import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createOrder, createPaymentAttempt, markOrderPaid, type Db } from "./index";
import {
  createPlan,
  createTestClub,
  TEST_NOW,
  type TestProduct,
} from "./test-support/commerce-fixtures";
import {
  failure,
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { TEST_MIN_PAYMENT_MINUTES, TEST_PROVIDER } from "./test-support/payments-fixtures";
import { resetCommerceTables } from "./test-support/reset-database";

const PLAN_PRICE = 90_000;

let db: Db;
let plan: TestProduct;
let phoneIndex = 0;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 1 });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function newOrder(): Promise<string> {
  phoneIndex += 1;
  const input = orderInput(plan.slug, PLAN_PRICE, { buyer: testBuyer(testPhone(phoneIndex)) });
  return unwrap(await createOrder(db, input)).orderId;
}

function start(orderId: string) {
  return createPaymentAttempt(db, {
    orderId,
    provider: TEST_PROVIDER,
    providerMode: "test",
    minPaymentMinutes: TEST_MIN_PAYMENT_MINUTES,
    now: TEST_NOW,
  });
}

describe("createPaymentAttempt لطلب غير معلّق", () => {
  it.each(["cancelled", "expired", "fulfilled", "partially_refunded", "refunded"] as const)(
    "طلب %s: يُرفض ومهلته لم تنته، بلا محاولة (EA-063)",
    async (status) => {
      const orderId = await newOrder();
      if (status === "cancelled" || status === "expired") {
        await db.$executeRaw`
          UPDATE orders SET status = ${status}::order_status,
            cancelled_at = CASE WHEN ${status} = 'cancelled' THEN created_at END,
            expired_at = CASE WHEN ${status} = 'expired' THEN expires_at END
          WHERE id = ${orderId}::uuid`;
      } else {
        const payment = {
          provider: TEST_PROVIDER,
          providerPaymentId: orderId,
          amountMinor: PLAN_PRICE,
          currency: "SAR",
        };
        unwrap(await markOrderPaid(db, { orderId, payment, now: TEST_NOW, actor: "provider" }));
        await db.$executeRaw`
          UPDATE orders SET status = ${status}::order_status,
            refunded_at = CASE WHEN ${status} = 'refunded' THEN now() END
          WHERE id = ${orderId}::uuid`;
      }
      expect(failure(await start(orderId))).toMatchObject({ reason: "order.not_payable" });
      expect(await db.paymentAttempt.count({ where: { orderId } })).toBe(0);
    },
  );

  it("الطلب المعلّق نفسه يُقبل", async () => {
    expect(unwrap(await start(await newOrder())).reused).toBe(false);
  });
});
