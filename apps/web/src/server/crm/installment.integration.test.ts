import {
  createDb,
  createOrder,
  endInstallmentPlan,
  markInstallmentPaid,
  markOrderPaid,
  recordFullRefund,
  runInstallmentPlans,
  staffActor,
  type Db,
} from "@masar/db";
import {
  createPlan,
  createTestClub,
  createTestStaff,
  installmentOrderInput,
  orderInput,
  resetCommerceTables,
  setInstallmentsEnabled,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runCrmDispatch } from "./dispatch";

/** خطة التقسيط إلى نظام العملاء (القرار 220) على قاعدة حقيقية. المستقبِل وهمي. */
const PRICE = 149_900;
const FIRST = 29_900;
const PART = 40_000;
const DAY_MS = 86_400_000;
const NOW = new Date("2027-01-20T07:00:00Z");
const target = { url: "https://crm.invalid/website_hook.php", secret: "s".repeat(40) };

let db: Db;
let clubId = "";
let slug = "";
let phone = 0;
let received: { id: string; event: string; data: Record<string, unknown> }[] = [];

const later = (days: number) => new Date(NOW.getTime() + days * DAY_MS);
const run = (now: Date) =>
  runCrmDispatch({
    db,
    target,
    fetchImpl: (_url, init) => {
      received.push(JSON.parse(init?.body as string) as (typeof received)[number]);
      return Promise.resolve(new Response(null, { status: 200 }));
    },
    clock: () => now,
  });
const changes = () => received.filter(({ event }) => event === "installment.updated");

async function paidPlan(own?: string): Promise<string> {
  phone += 1;
  const plan = { clubId, slug, priceMinor: PRICE };
  const input = await installmentOrderInput(db, plan, own ?? testPhone(phone), { now: NOW });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test_pay",
    providerPaymentId: `first-${orderId}`,
    amountMinor: FIRST,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: NOW }));
  return orderId;
}

const pay = async (orderId: string, sequence: number, now: Date) =>
  unwrap(
    await markInstallmentPaid(db, {
      orderId,
      sequence,
      payment: {
        provider: "test_pay",
        providerPaymentId: `part-${String(sequence)}-${orderId}`,
        amountMinor: PART,
        currency: "SAR",
      },
      actor: "provider",
      now,
    }),
  );

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});
beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  ({ slug } = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 }));
  await setInstallmentsEnabled(db, clubId, true);
  received = [];
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("خطة التقسيط في نظام العملاء", () => {
  it("الطلب يحمل المحصَّل والإجمالي والموعد القادم، والقسط المدفوع يُرسل مرة", async () => {
    const orderId = await paidPlan();
    await run(later(0));
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      event: "order.paid",
      data: {
        totalMinor: PRICE,
        installments: {
          status: "active",
          frequency: "monthly",
          totalMinor: PRICE,
          collectedMinor: FIRST,
          parts: 3,
          paidParts: 0,
          nextDueOn: "2027-02-19",
          nextAmountMinor: PART,
          asOf: NOW.getTime(),
        },
      },
    });
    await pay(orderId, 1, later(30));
    await run(later(30));
    await run(later(30));
    expect(changes()).toHaveLength(1);
    expect(changes()[0]?.data).toMatchObject({
      orderId,
      installments: { collectedMinor: FIRST + PART, paidParts: 1, nextDueOn: "2027-03-21" },
    });
    expect(JSON.stringify(changes())).not.toMatch(/\+966|test_pay|part-/u);
  });

  it("آخر قسط: مكتملة بلا موعد قادم", async () => {
    const orderId = await paidPlan();
    for (const sequence of [1, 2, 3]) {
      await pay(orderId, sequence, later(sequence));
    }
    await run(later(4));
    expect(changes()).toHaveLength(3);
    expect(changes().at(-1)?.data.installments).toMatchObject({
      status: "completed",
      collectedMinor: PRICE,
      paidParts: 3,
      nextDueOn: null,
      nextAmountMinor: null,
    });
  });

  it("الإيقاف والتعثر يصلان", async () => {
    await paidPlan();
    const fail = (_id: string, error: unknown) => {
      throw error;
    };
    const statuses: unknown[] = [];
    for (let day = 30; day <= 60 && statuses.length < 2; day += 1) {
      await runInstallmentPlans(db, later(day), fail);
      await db.$executeRaw`
        UPDATE installment_messages SET state = 'sent', attempts = 1, attempted_at = ${later(day)},
          sent_at = ${later(day)} WHERE state = 'pending'`;
      received = [];
      await run(later(day));
      statuses.push(
        ...changes().map(({ data }) => (data.installments as { status: string }).status),
      );
    }
    expect(statuses).toEqual(["suspended", "defaulted"]);
  });

  it("إنهاء الخطة من اللوحة يصل", async () => {
    const orderId = await paidPlan();
    const actor = staffActor("0198f000-0000-7000-8000-000000000009");
    unwrap(
      await endInstallmentPlan(db, {
        ...{ orderId, clubId, actor, now: later(1) },
        reason: "customer_request",
      }),
    );
    await run(later(1));
    expect(changes()[0]?.data.installments).toMatchObject({
      status: "cancelled",
      coverEndsOn: null,
    });
  });

  it("استرداد كامل يغلق الخطة عند المستقبِل أيضًا", async () => {
    const orderId = await paidPlan();
    const actor = staffActor((await createTestStaff(db, clubId)).id);
    const refund = { reference: "RF-1", reason: "بطلب العميل" };
    unwrap(await recordFullRefund(db, { orderId, clubId, actor, now: later(1), refund }));
    await run(later(1));
    expect(changes()[0]?.data.installments).toMatchObject({ status: "cancelled" });
  });

  it("جدّد بالتقسيط فوق اشتراك دفعه كاملًا ثم فقده: أيامه المدفوعة تصل", async () => {
    const mobile = testPhone(900);
    const month = await createPlan(db, clubId, { priceMinor: FIRST, durationMonths: 1 });
    const buyer = testBuyer(mobile);
    const input = orderInput(month.slug, FIRST, { buyer, now: NOW });
    const { orderId: first } = unwrap(await createOrder(db, input));
    const payment = {
      ...{ provider: "test_pay", providerPaymentId: "full" },
      ...{ amountMinor: FIRST, currency: "SAR" },
    };
    unwrap(await markOrderPaid(db, { orderId: first, payment, actor: "provider", now: NOW }));
    const orderId = await paidPlan(mobile);
    const actor = staffActor((await createTestStaff(db, clubId)).id);
    const end = { orderId, clubId, actor, now: later(1), reason: "not_paying" as const };
    unwrap(await endInstallmentPlan(db, end));
    await run(later(1));
    expect(changes()[0]?.data.installments).toMatchObject({ coverEndsOn: "2027-02-19" });
  });
});
