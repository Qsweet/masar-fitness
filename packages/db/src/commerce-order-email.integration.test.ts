import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./client";
import { createOrder } from "./commerce";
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
} from "./test-support";

const PRICE = 100_000;
const EMAIL = "buyer@example.com";
let db: Db;
let plan: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  plan = await createPlan(db, await createTestClub(db), { priceMinor: PRICE, durationMonths: 1 });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const input = (index: number) =>
  orderInput(plan.slug, PRICE, { buyer: testBuyer(testPhone(index)) });

describe("بريد العميل على الطلب", () => {
  it("يُحفظ كما وصل، والمفتاح نفسه بالبريد نفسه إعادة، وببريد آخر تعارض", async () => {
    const request = { ...input(1), customerEmail: EMAIL };
    const created = unwrap(await createOrder(db, request));
    const row = await db.order.findUniqueOrThrow({ where: { id: created.orderId } });
    expect(row.customerEmail).toBe(EMAIL);
    expect(unwrap(await createOrder(db, request)).replayed).toBe(true);
    const other = await createOrder(db, { ...request, customerEmail: "other@example.com" });
    expect(other.ok ? null : other.error.reason).toBe("order.idempotency_key_reused");
  });

  it("طلب بلا بريد يبقى صالحًا", async () => {
    const created = unwrap(await createOrder(db, input(2)));
    const row = await db.order.findUniqueOrThrow({ where: { id: created.orderId } });
    expect(row.customerEmail).toBeNull();
  });

  it.each(["Buyer@example.com", "buyer", "a b@example.com", `${"a".repeat(250)}@example.com`])(
    "القاعدة ترفض بريدًا غير موحَّد: %s",
    async (customerEmail) => {
      await expect(createOrder(db, { ...input(3), customerEmail })).rejects.toThrow();
      expect(await db.customer.count({ where: { phoneE164: testPhone(3) } })).toBe(0);
    },
  );
});
