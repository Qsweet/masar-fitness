import { createDb, createOrder, type Db } from "@masar/db";
import {
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createLogSink } from "./bnpl-test-fixtures";

/** حادثة تقسيط بلا محاولة لكل دفعة لا لكل طلب (القرار 213): إغلاق واحدة لا يُسكت ما بعدها. */
const PRICE = 149_950;
const db: Db = createDb(testDatabaseUrl());

vi.mock("../db", () => ({ getDb: () => db }));
vi.mock("../logger", () => ({ logger: createLogSink().logger }));
vi.mock("../messaging/order-receipt", () => ({ dispatchOrderReceiptIfNeeded: vi.fn() }));

const { settleVerifiedBnpl } = await import("./bnpl-settlement");

let reference = "";

beforeAll(async () => {
  await resetCommerceTables(db);
  const clubId = await createTestClub(db);
  const plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 });
  const buyer = testBuyer(testPhone(1));
  const { orderId } = unwrap(
    await createOrder(db, orderInput(plan.slug, PRICE, { now: new Date(), buyer })),
  );
  ({ reference } = await db.order.findUniqueOrThrow({ where: { id: orderId } }));
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

it("دفعة ثالثة بعد إغلاق حادثة الثانية: حادثة جديدة، وإعادة الثانية نفسها لا تفتحها", async () => {
  const pay = (providerPaymentId: string) =>
    settleVerifiedBnpl("tamara", {
      ok: true,
      providerPaymentId,
      orderReference: reference,
      amountMinor: PRICE,
      currency: "SAR",
    });
  const open = () => db.paymentIncident.findMany({ where: { resolvedAt: null } });
  expect(await pay("p1")).toBe("settled");
  expect(await pay("p2")).toBe("incident");
  await db.paymentIncident.updateMany({
    data: { resolvedAt: new Date(), resolution: "money_returned: x", resolvedBy: "staff:x" },
  });
  await pay("p2");
  expect(await open()).toEqual([]);
  await pay("p3");
  expect((await open()).map(({ data }) => data)).toMatchObject([{ providerPaymentId: "p3" }]);
});
