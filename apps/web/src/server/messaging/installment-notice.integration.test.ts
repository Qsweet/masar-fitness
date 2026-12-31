import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createPlan,
  createTestClub,
  installmentOrderInput,
  resetCommerceTables,
  setInstallmentsEnabled,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { sendCustomerMessage, channel } = vi.hoisted(() => ({
  sendCustomerMessage: vi.fn<(input: { text: string; kind: string }) => Promise<unknown>>(),
  channel: { current: "webhook" },
}));
vi.mock("server-only", () => ({}));
vi.mock("./transport", async (original) => ({
  ...(await original<object>()),
  sendCustomerMessage,
  installmentChannel: () => channel.current,
}));

import { runInstallments } from "./installment-notice";

/** مرسِل تنبيهات الأقساط على قاعدة حقيقية، والبوابة محاكاة. */
const YEAR_PRICE = 149_900;
const FIRST = 29_900;
const DAY_MS = 86_400_000;
const PART_DAYS = 30;

let db: Db;
let clubId: string;
let slug: string;
let phoneIndex = 0;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  ({ slug } = await createPlan(db, clubId, { priceMinor: YEAR_PRICE, durationMonths: 12 }));
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE installment_settings, memberships, order_items, orders, customers CASCADE`;
  await setInstallmentsEnabled(db, clubId, true);
  channel.current = "webhook";
  sendCustomerMessage.mockReset();
  sendCustomerMessage.mockResolvedValue({ delivered: true, channel: "webhook" });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

/** خطة سنة شهرية يستحق قسطها الأول اليوم. */
async function duePlan(): Promise<string> {
  const paidAt = new Date(Date.now() - PART_DAYS * DAY_MS);
  phoneIndex += 1;
  const plan = { clubId, slug, priceMinor: YEAR_PRICE };
  const input = await installmentOrderInput(db, plan, testPhone(phoneIndex), { now: paidAt });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test_pay",
    providerPaymentId: `pay-${orderId}`,
    amountMinor: FIRST,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: paidAt }));
  return orderId;
}

const states = (orderId: string) =>
  db.installmentMessage.findMany({
    where: { orderId },
    orderBy: { kind: "asc" },
    select: { kind: true, state: true, lastReason: true },
  });

describe("runInstallments", () => {
  it("يرسل رابط القسط مرة واحدة بنصه ومبلغه وصفحة طلبه", async () => {
    const orderId = await duePlan();
    const summary = await runInstallments(new Date());
    expect(summary.notices).toMatchObject({ configured: true, sent: 1, retry: 0 });
    await runInstallments(new Date());
    expect(sendCustomerMessage).toHaveBeenCalledTimes(1);
    const { publicToken } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    const message = sendCustomerMessage.mock.calls[0]?.[0];
    expect(message?.kind).toBe("installment");
    expect(message?.text).toContain("القسط 1 من 3");
    expect(message?.text).toContain("400 ر.س");
    expect(message?.text).toContain(`/ar/checkout/orders/${publicToken}`);
    expect(message?.text).not.toMatch(/[{}]/u);
  });

  it("بلا بوابة رسائل: لا يُحجز شيء، فلا تبدأ مهلة ولا يُجمَّد أحد", async () => {
    channel.current = "unconfigured";
    const orderId = await duePlan();
    expect((await runInstallments(new Date())).notices).toMatchObject({
      configured: false,
      sent: 0,
    });
    expect(await states(orderId)).toEqual([{ kind: "due", state: "pending", lastReason: null }]);
  });

  it("سُدد القسط قبل الإرسال: لا يُطالَب به العميل", async () => {
    const orderId = await duePlan();
    channel.current = "unconfigured";
    await runInstallments(new Date());
    await db.$executeRaw`
      UPDATE installments SET paid_at = now(), paid_provider = 'test_pay', paid_provider_payment_id = 'p-1'
      WHERE order_id = ${orderId}::uuid AND sequence = 1`;
    channel.current = "webhook";
    expect((await runInstallments(new Date())).notices).toMatchObject({ sent: 0, skipped: 1 });
    expect(sendCustomerMessage).not.toHaveBeenCalled();
  });

  it("واتساب النادي مفصول: تتوقف الدورة، ولا يذهب التنبيه إلى المراجعة مهما طال", async () => {
    await duePlan();
    await duePlan();
    channel.current = "club";
    const outcome = { kind: "not_sent", reason: "club_down" };
    sendCustomerMessage.mockResolvedValue({ delivered: false, channel: "club", outcome });
    for (let cycle = 0; cycle < 8; cycle += 1) {
      expect((await runInstallments(new Date())).notices).toMatchObject({ retry: 1, review: 0 });
    }
    expect(sendCustomerMessage).toHaveBeenCalledTimes(8);
    expect(await db.installmentMessage.count({ where: { state: "pending" } })).toBe(2);
  });
});
