import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  analyzeTable,
  createApprovedDigitalProgram,
  createTestClub,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type ApprovedDigitalProgram,
} from "@masar/db/test-support";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

/**
 * دورة التسليم وإحصاءات `digital_delivery` قديمة (ENG-093): كان الحجز الواحد يأخذ صفوفًا أخرى لا تعود
 * للعامل، فلا تُرسل ويجدها الكنس محجوزة وينقلها إلى المراجعة.
 */
const PRICE = 49_900;
const LATER_ORDERS = 5;

let db: Db;
let offer: ApprovedDigitalProgram;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ SITE_URL: "https://shop.example.test" }) }));

const { runDigitalDispatch } = await import("./delivery");

async function paidProgram(index: number): Promise<void> {
  const now = new Date();
  const input = orderInput(offer.program.slug, PRICE, {
    buyer: testBuyer(testPhone(index)),
    digital: { ...offer.checkout, email: `member${String(index)}@example.test` },
    now,
  });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, now, actor: "provider" }));
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const clubId = await createTestClub(db, { membershipStartRule: null });
  offer = await createApprovedDigitalProgram(db, clubId, PRICE);
  vi.stubEnv("ONLINE_MAIL_URL", "");
  vi.stubEnv("NADARO_WEBHOOK_URL", "https://nadaro.example.test/hook");
  vi.stubEnv("NADARO_WEBHOOK_TOKEN", "nadaro-token");
});

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await resetCommerceTables(db);
  await db.$disconnect();
});

it("كل صف يُرسل في الدورة نفسها، ولا صف محجوز بلا عامل", async () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 200 })));
  vi.stubGlobal("fetch", fetchMock);
  await paidProgram(0);
  await db.digitalDelivery.deleteMany({ where: { target: { not: "nadaro" } } });
  await analyzeTable(db, "digital_delivery");
  for (let index = 1; index <= LATER_ORDERS; index += 1) {
    await paidProgram(index);
  }
  expect(await runDigitalDispatch()).toMatchObject({ sent: LATER_ORDERS + 1, review: 0 });
  expect(fetchMock).toHaveBeenCalledTimes(LATER_ORDERS + 1);
  expect(await db.digitalDelivery.count({ where: { state: "sending" } })).toBe(0);
});
