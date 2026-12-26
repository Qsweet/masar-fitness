import { createDb, createOrder, type Db } from "@masar/db";
import {
  createServiceProduct,
  createTestClub,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** القرار 173: قائمة السلال المتروكة لا تسمّي خدمة خاصة. قيم اختبار. */
const PRICE = 95_000;
const NOW = new Date("2027-01-10T07:00:00Z");
const TERMS = {
  package: { kind: "sessions", sessions: 8 },
  validityDays: 45,
  sessionMinutes: 45,
} as const;

const db: Db = createDb(testDatabaseUrl());
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { listAbandonedOrders } = await import("./abandoned");

let clubId: string;

beforeAll(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function pendingOrder(category: "rehab" | "swimming", phone: number): Promise<string> {
  const offer = { ...TERMS, category, private: category === "rehab" };
  const service = await createServiceProduct(db, clubId, PRICE, offer);
  const input = orderInput(service.slug, PRICE, {
    buyer: testBuyer(testPhone(phone)),
    now: NOW,
    allowService: true,
  });
  return unwrap(await createOrder(db, input)).orderId;
}

describe("السلال المتروكة والخدمة الخاصة", () => {
  it("طلب التأهيل بلا اسم، وطلب السباحة باسمه", async () => {
    const rehab = await pendingOrder("rehab", 1);
    const swim = await pendingOrder("swimming", 2);
    const rows = await listAbandonedOrders(clubId, NOW);
    const names = new Map(rows.map((row) => [row.id, row.itemName]));
    expect(names.get(rehab)).toBeNull();
    expect(names.get(swim)).toBe("خدمة اختبار");
  });
});
