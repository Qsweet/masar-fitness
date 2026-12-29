import { randomUUID } from "node:crypto";
import {
  createDb,
  createOrder,
  markOrderPaid,
  recordFullRefund,
  staffActor,
  type Db,
} from "@masar/db";
import {
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  TEST_PROVIDER,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runCrmDispatch } from "./dispatch";

/** حادثة الدفع إلى نظام العملاء (القرار 213) على قاعدة حقيقية. المستقبِل وهمي. */
const PRICE = 90_000;
const NOW = new Date("2027-01-20T07:00:00Z");
const DAY_MS = 86_400_000;
const target = { url: "https://crm.invalid/website_hook.php", secret: "s".repeat(40) };

let db: Db;
let clubId = "";
let slug = "";
let phone = 0;
let status = 200;
let received: { event: string; data: Record<string, unknown> }[] = [];

const later = (ms: number) => new Date(NOW.getTime() + ms);
const run = (now = NOW) =>
  runCrmDispatch({
    db,
    target,
    fetchImpl: (_url, init) => {
      received.push(JSON.parse(init?.body as string) as (typeof received)[number]);
      return Promise.resolve(new Response(null, { status }));
    },
    clock: () => now,
  });
const incidents = () => received.filter(({ event }) => event === "order.incident");

async function order(paid: boolean): Promise<string> {
  phone += 1;
  const buyer = testBuyer(testPhone(phone));
  const { orderId } = unwrap(await createOrder(db, orderInput(slug, PRICE, { buyer, now: NOW })));
  if (paid) {
    const payment = {
      provider: TEST_PROVIDER,
      providerPaymentId: `tp_${orderId}`,
      amountMinor: PRICE,
      currency: "SAR",
    };
    unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: NOW }));
  }
  return orderId;
}

const open = (orderId: string, kind: string, openedAt = NOW) =>
  db.paymentIncident.create({ data: { clubId, orderId, kind, data: {}, openedAt } });

const close = (id: string) =>
  db.paymentIncident.update({
    where: { id },
    data: { resolvedAt: NOW, resolution: "money_returned: اختبار", resolvedBy: "staff:x" },
  });

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});
beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  slug = (await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 })).slug;
  received = [];
  status = 200;
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("حادثة دفع", () => {
  it("تصل مرة بالمرجع والنوع وحدهما، وحادثتان على طلب واحد تنبيهان", async () => {
    const orderId = await order(false);
    const { reference } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    await open(orderId, "amount_mismatch");
    await run();
    await run(later(1));
    expect(incidents().map(({ data }) => data)).toEqual([
      { orderId, reference, kind: "amount_mismatch", openedAt: NOW.toISOString() },
    ]);
    await open(orderId, "capture_failed");
    await run(later(2));
    expect(incidents()).toHaveLength(2);
  });

  it("العكس على اشتراك مدفوع يحمله `order.reversed` وحده", async () => {
    await open(await order(true), "provider_reversed");
    await run();
    expect(received.map(({ event }) => event).sort()).toEqual(["order.paid", "order.reversed"]);
  });

  it("المحاولة العالقة والمغلقة والأقدم من شهر لا تُرسل", async () => {
    await open(await order(false), "stuck_pending");
    await open(await order(false), "amount_mismatch", later(-31 * DAY_MS));
    await close((await open(await order(false), "amount_mismatch")).id);
    expect(await run()).toMatchObject({ queued: 0 });
  });

  it("أُغلقت بعد إدراجها وقبل وصولها: لا تنبيه بما انتهى", async () => {
    const { id } = await open(await order(false), "late_payment_not_payable");
    status = 500;
    expect(await run()).toMatchObject({ queued: 1, retry: 1 });
    await close(id);
    status = 200;
    expect(await run(later(120_000))).toMatchObject({ sent: 0, skipped: 1 });
  });
});

describe("استرداد كامل مسجَّل (القرار 214)", () => {
  const refund = (orderId: string) =>
    recordFullRefund(db, {
      orderId,
      clubId,
      refund: { reference: orderId, reason: "طلب العميل" },
      actor: staffActor(randomUUID()),
      now: NOW,
    });

  it("بلا حادثة: `order.reversed` مرة، بالمعرّف والمرجع وحدهما", async () => {
    const orderId = await order(true);
    const { reference } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    unwrap(await refund(orderId));
    await run();
    await run(later(DAY_MS));
    expect(received.map(({ event }) => event)).toEqual(["order.paid", "order.reversed"]);
    expect(received[1]?.data).toEqual({ orderId, reference });
  });

  it("وحادثة عكس على الطلب نفسه: تنبيه واحد لا اثنان", async () => {
    const orderId = await order(true);
    await open(orderId, "provider_reversed");
    await run();
    unwrap(await refund(orderId));
    await run(later(1_000));
    expect(received.filter(({ event }) => event === "order.reversed")).toHaveLength(1);
  });
});
