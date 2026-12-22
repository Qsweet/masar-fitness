import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  TEST_NOW,
  TEST_PROVIDER,
  testDatabaseUrl,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * الإيصال على قاعدة حقيقية (P1-3): سطر `order.receipt_sent` بفاعل `system` ومصدر `messaging` في
 * البيانات يجتاز قيد `audit_logs_actor_known` (قبل ترحيل 20261224100000 وبعده)، فلا يُعاد الإرسال مع كل
 * زيارة. الإرسال مستبدل.
 */
const PLAN_PRICE = 90_000;
let db: Db;
let orderId = "";

vi.mock("@/server/db", () => ({ getDb: () => db }));
type SendMessage = (input: {
  readonly text: string;
}) => Promise<{ delivered: boolean; channel: string }>;
const sendCustomerMessage = vi.fn<SendMessage>(() =>
  Promise.resolve({ delivered: true, channel: "webhook" }),
);
vi.mock("./transport", () => ({ sendCustomerMessage }));

const { dispatchOrderReceiptIfNeeded } = await import("./order-receipt");

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const clubId = await createTestClub(db);
  const plan = await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 1 });
  const created = unwrap(await createOrder(db, orderInput(plan.slug, PLAN_PRICE)));
  orderId = created.orderId;
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  const payment = {
    provider: TEST_PROVIDER,
    providerPaymentId: "tp_receipt_1",
    amountMinor: order.totalMinor,
    currency: order.currency,
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: TEST_NOW }));
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("dispatchOrderReceiptIfNeeded على قاعدة حقيقية", () => {
  it("يرسل مرة واحدة ويسجّلها، والنداء الثاني لا يرسل", async () => {
    await dispatchOrderReceiptIfNeeded(orderId);
    await dispatchOrderReceiptIfNeeded(orderId);
    expect(sendCustomerMessage).toHaveBeenCalledTimes(1);
    expect(sendCustomerMessage.mock.calls[0]?.[0].text).toContain(process.env.SITE_URL ?? "");
    const rows = await db.auditLog.findMany({
      where: { entityType: "order", entityId: orderId, action: "order.receipt_sent" },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actor).toBe("system");
    expect(rows[0]?.data).toMatchObject({ source: "messaging", channel: "webhook" });
  });
});
