import { randomUUID } from "node:crypto";
import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { parseBuyerName } from "@masar/domain";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

const PRICE = 90_000;
const PHONE = testPhone(1);
const PAID_AT = new Date("2027-01-01T09:00:00Z");
const LATER = new Date("2027-01-02T09:00:00Z");
let db: Db;
let plan: TestProduct;

vi.mock("@/server/wallet/topup-open", () => ({ walletTopupOpen: () => false }));
vi.mock("@/server/db", () => ({ getDb: () => db }));
const { loadMemberSnapshot } = await import("./lookup");

async function order(name: string, now: Date): Promise<string> {
  const buyer = { ...testBuyer(PHONE), name: unwrap(parseBuyerName(name)) };
  return unwrap(await createOrder(db, orderInput(plan.slug, PRICE, { now, buyer }))).orderId;
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  plan = await createPlan(db, await createTestClub(db), { priceMinor: PRICE, durationMonths: 3 });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

it("اسم غريب كتب جوال العضو ولم يدفع لا يظهر في حسابه", async () => {
  await order("غريب أول", PAID_AT);
  expect((await loadMemberSnapshot(PHONE, "ar", PAID_AT))?.customerName).toBe("");

  const orderId = await order("صاحب الجوال", PAID_AT);
  const payment = {
    provider: "test_pay",
    providerPaymentId: randomUUID(),
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: PAID_AT }));
  await order("غريب ثانٍ", LATER);
  expect((await loadMemberSnapshot(PHONE, "ar", LATER))?.customerName).toBe("صاحب الجوال");
});
