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
const CONCURRENT_CALLERS = 8;
const SEND_DELAY_MS = 150;
let db: Db;
let orderId = "";
let secondOrderId = "";

vi.mock("@/server/db", () => ({ getDb: () => db }));
type SendMessage = (input: {
  readonly text: string;
}) => Promise<{ delivered: boolean; channel: string }>;
const sendCustomerMessage = vi.fn<SendMessage>(() =>
  Promise.resolve({ delivered: true, channel: "webhook" }),
);
vi.mock("./transport", () => ({ sendCustomerMessage }));

const { dispatchOrderReceiptIfNeeded } = await import("./order-receipt");

async function paidOrder(planSlug: string, providerPaymentId: string): Promise<string> {
  const created = unwrap(await createOrder(db, orderInput(planSlug, PLAN_PRICE)));
  const order = await db.order.findUniqueOrThrow({ where: { id: created.orderId } });
  const payment = {
    provider: TEST_PROVIDER,
    providerPaymentId,
    amountMinor: order.totalMinor,
    currency: order.currency,
  };
  unwrap(await markOrderPaid(db, { orderId: order.id, payment, actor: "provider", now: TEST_NOW }));
  return order.id;
}

const sentRows = (id: string) =>
  db.auditLog.findMany({
    where: { entityType: "order", entityId: id, action: "order.receipt_sent" },
  });

const dispatchTogether = (id: string) =>
  Promise.all(Array.from({ length: CONCURRENT_CALLERS }, () => dispatchOrderReceiptIfNeeded(id)));

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const clubId = await createTestClub(db);
  const plan = await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 1 });
  orderId = await paidOrder(plan.slug, "tp_receipt_1");
  const other = await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 1 });
  secondOrderId = await paidOrder(other.slug, "tp_receipt_2");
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
    const rows = await sentRows(orderId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actor).toBe("system");
    expect(rows[0]?.data).toMatchObject({ source: "messaging", channel: "webhook" });
  });

  it("نداءات متزامنة للطلب نفسه ترسل مرة واحدة، وفشل الإرسال يعاد ثم يرسل مرة واحدة", async () => {
    sendCustomerMessage.mockClear();
    const slow = (delivered: boolean) => async () => {
      await new Promise((resolve) => setTimeout(resolve, SEND_DELAY_MS));
      return { delivered, channel: "webhook" };
    };
    sendCustomerMessage.mockImplementation(slow(false));
    await dispatchTogether(secondOrderId);
    expect(sendCustomerMessage).toHaveBeenCalledTimes(1);
    expect(await sentRows(secondOrderId)).toHaveLength(0);

    sendCustomerMessage.mockClear();
    sendCustomerMessage.mockImplementation(slow(true));
    await dispatchTogether(secondOrderId);
    await dispatchOrderReceiptIfNeeded(secondOrderId);
    expect(sendCustomerMessage).toHaveBeenCalledTimes(1);
    expect(await sentRows(secondOrderId)).toHaveLength(1);
  });
});
