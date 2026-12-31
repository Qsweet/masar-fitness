import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { formatPlainDate, parsePlainDate } from "@masar/domain";
import {
  claimInstallmentMessage,
  confirmInstallmentMessage,
  createDb,
  createOrder,
  endInstallmentPlan,
  finishInstallmentMessage,
  getInstallmentDeskPlan,
  installmentTotals,
  listInstallmentPlans,
  loadMembershipStandings,
  markOrderPaid,
  periodSalesByPlan,
  recordInstallmentPayment,
  recordManualPayment,
  resendInstallmentMessage,
  rescheduleInstallment,
  runInstallmentPlans,
  type Db,
  type PlanDeskView,
} from "./index";
import { recordFullRefund } from "./orders-admin/record-refund";
import { createPaymentAttempt } from "./payments";
import {
  createPlan,
  createTestClub,
  createTestStaff,
  failure,
  installmentOrderInput,
  resetCommerceTables,
  setInstallmentsEnabled,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "./test-support";

/** خطط التقسيط في اللوحة (القرار 220، الدفعة 4). الأقساط 400 × 3 في 2027-02-09 و03-11 و04-10. */
const PRICE = 149_900;
const PAID = new Date("2027-01-10T09:00:00.000Z");
const on = (date: string) => new Date(`${date}T09:00:00.000Z`);
const day = (date: string) => unwrap(parsePlainDate(date));

let db: Db;
let clubId: string;
let staffId: string;
let year: TestProduct;
let index = 0;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  staffId = (await createTestStaff(db, clubId)).id;
  year = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE installment_settings, audit_logs, memberships, order_items, orders, customers CASCADE`;
  await setInstallmentsEnabled(db, clubId, true);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function newOrder(): Promise<string> {
  index += 1;
  const product = { clubId, slug: year.slug, priceMinor: PRICE };
  const input = await installmentOrderInput(db, product, testPhone(index + 500), { now: PAID });
  return unwrap(await createOrder(db, input)).orderId;
}

async function activePlan(): Promise<string> {
  const orderId = await newOrder();
  const payment = {
    ...{ provider: "test_pay", providerPaymentId: `first-${orderId}` },
    ...{ amountMinor: 29_900, currency: "SAR" },
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: PAID }));
  return orderId;
}

const target = (orderId: string, date: string) => ({
  ...{ orderId, clubId, now: on(date) },
  actor: `staff:${staffId}` as const,
});
const plan = async (orderId: string, date: string) => {
  const found = await getInstallmentDeskPlan(db, clubId, orderId, on(date));
  if (found === null) throw new Error("لا خطة");
  return found;
};
const membership = async (orderId: string) =>
  (await db.membership.findUniqueOrThrow({ where: { orderId } })).status;

/** يوم كامل: الدورة ثم إرسال كل ما في الطابور. */
async function dayRun(date: string): Promise<void> {
  const fail = (_: string, error: unknown) => {
    throw error;
  };
  await runInstallmentPlans(db, on(date), fail);
  for (;;) {
    const claim = await claimInstallmentMessage(db, on(date));
    if (claim === null) return;
    const sent = { decision: { kind: "sent" } as const, status: 200 };
    await finishInstallmentMessage(db, claim, sent, on(date));
  }
}

async function suspended(): Promise<string> {
  const orderId = await activePlan();
  await dayRun("2027-02-09");
  await dayRun("2027-02-13");
  expect((await plan(orderId, "2027-02-13")).status).toBe("suspended");
  return orderId;
}

const pay = (orderId: string, date: string, externalReference: string, sequence = 1) =>
  recordInstallmentPayment(db, {
    ...{ orderId, clubId, sequence, staffId, now: on(date) },
    details: { method: "paid_at_club", externalReference, receivedOn: day(date) },
  });

describe("قراءة الخطط", () => {
  it("الأرقام والتبويبات: من يحتاج متابعة أولًا، ولا يظهر طلب لم تُدفع دفعته الأولى", async () => {
    const late = await suspended();
    const calm = await activePlan();
    await newOrder();
    const now = on("2027-02-08");
    const list = (view: PlanDeskView, search?: string) =>
      listInstallmentPlans(db, {
        ...{ clubId, view, page: 1, pageSize: 10, now },
        ...(search === undefined ? {} : { search }),
      });
    const all = await list("all");
    expect(all.plans.map(({ orderId }) => orderId)).toEqual([late, calm]);
    expect(all.counts).toEqual({ attention: 1, running: 2, completed: 0, ended: 0, all: 2 });
    expect((await list("attention")).plans.map(({ orderId }) => orderId)).toEqual([late]);
    const { reference } = await plan(calm, "2027-02-08");
    expect((await list("all", reference.toLowerCase())).plans[0]?.orderId).toBe(calm);
    expect((await list("all", "لا أحد")).total).toBe(0);
    const totals = await installmentTotals(db, clubId, now);
    expect(totals).toMatchObject({ running: 2, suspended: 1, dueSoonCount: 2, overdueCount: 0 });
    expect(totals.remaining.amountMinor).toBe(240_000);
    expect(totals.dueSoon.amountMinor).toBe(80_000);
  });

  it("تفصيل الخطة: المحصَّل والباقي والقسط التالي ويوم الفقدان", async () => {
    const orderId = await suspended();
    const found = await plan(orderId, "2027-02-14");
    expect(found).toMatchObject({
      status: "suspended",
      frequency: "monthly",
      next: { sequence: 1 },
    });
    expect(found.collected.amountMinor).toBe(29_900);
    expect(found.remaining.amountMinor).toBe(120_000);
    expect(found.maskedPhone).not.toContain("5000");
    expect(found.outlook?.stage).toBe("suspended");
    const until = found.outlook?.until ?? null;
    expect(until === null ? null : formatPlainDate(until)).toBe("2027-02-27");
    expect(await getInstallmentDeskPlan(db, staffId, orderId, PAID)).toBeNull();
  });
});

describe("سداد استلمه الموظف", () => {
  it("يسدد القسط ويعيد المجمَّد، ولا يُسجَّل مرتين", async () => {
    const orderId = await suspended();
    unwrap(await pay(orderId, "2027-02-15", "RC-1001"));
    const after = await plan(orderId, "2027-02-15");
    expect(after.status).toBe("active");
    expect(after.collected.amountMinor).toBe(69_900);
    expect(after.installments[0]?.manual).toMatchObject({ externalReference: "RC-1001" });
    expect(await membership(orderId)).toBe("active");
    expect(failure(await pay(orderId, "2027-02-15", "RC-1002")).reason).toBe(
      "installments.not_next",
    );
  });

  it("إيراد «نظرة عامة»: الدفعة الأولى يومها، والقسط يوم سداده، والطلب واحد", async () => {
    const orderId = await activePlan();
    unwrap(await pay(orderId, "2027-02-01", "RC-OV"));
    const february = { start: on("2027-01-31"), end: on("2027-02-05") };
    const all = { start: on("2027-01-01"), end: on("2027-02-05") };
    expect(await periodSalesByPlan(db, clubId, february)).toMatchObject([
      { orders: 0, revenueMinor: 40_000 },
    ]);
    expect(await periodSalesByPlan(db, clubId, all)).toMatchObject([
      { orders: 1, revenueMinor: 69_900 },
    ]);
  });

  it("المرجع الواحد لا يسدد قسطين ولا خطتين", async () => {
    const [first, second] = [await activePlan(), await activePlan()];
    unwrap(await pay(first, "2027-02-01", "TRF-77"));
    expect(failure(await pay(second, "2027-02-01", "trf 77")).reason).toBe(
      "manual_payment.reference_used",
    );
    expect(failure(await pay(first, "2027-02-01", "TRF 77", 2)).reason).toBe(
      "manual_payment.reference_used",
    );
  });

  it("حوالة واحدة لا تسوّي طلبًا وقسطًا معًا ولو سُجّلتا في اللحظة نفسها", async () => {
    const [orderId, installmentOrder] = [await newOrder(), await activePlan()];
    const now = new Date(PAID.getTime() + 60_000);
    const details = {
      method: "bank_transfer" as const,
      ...{ externalReference: "XR-1", note: "", receivedOn: day("2027-01-10") },
    };
    const whole = recordManualPayment(db, {
      ...{ orderId, clubId, staffId, now, details, paymentId: randomUUID() },
      ...{ amountMinor: 29_900, currency: "SAR" },
    });
    const part = recordInstallmentPayment(db, {
      ...{ orderId: installmentOrder, clubId, staffId, now, sequence: 1, details },
    });
    const results = await Promise.all([whole, part]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.flatMap((result) => (result.ok ? [] : [result.error.reason]))).toEqual([
      "manual_payment.reference_used",
    ]);
  });

  it("لا يُسجَّل ولا يُغيَّر شيء والعميل يدفع الآن", async () => {
    const orderId = await activePlan();
    const now = on("2027-02-01");
    unwrap(
      await createPaymentAttempt(db, {
        ...{ orderId, provider: "test_pay", providerMode: "test", minPaymentMinutes: 1 },
        ...{ installment: 1, now },
      }),
    );
    const busy = "installments.payment_in_progress";
    expect(failure(await pay(orderId, "2027-02-01", "RC-5")).reason).toBe(busy);
    const end = { ...target(orderId, "2027-02-01"), reason: "customer_request" as const };
    expect(failure(await endInstallmentPlan(db, end)).reason).toBe(busy);
  });
});

describe("موعد جديد", () => {
  it("المجمَّد يعود، والموعد الجديد دورة كاملة: رابط ثم سماح ثم تجميد ثم فقدان", async () => {
    const orderId = await suspended();
    const move = { sequence: 1, dueOn: day("2027-02-20"), shiftRest: false };
    unwrap(await rescheduleInstallment(db, { ...target(orderId, "2027-02-14"), ...move }));
    expect(await plan(orderId, "2027-02-14")).toMatchObject({
      ...{ status: "active", outlook: { stage: "upcoming" } },
    });
    expect(await membership(orderId)).toBe("active");
    await dayRun("2027-02-20");
    await dayRun("2027-02-24");
    expect((await plan(orderId, "2027-02-24")).status).toBe("suspended");
    await dayRun("2027-03-10");
    expect((await plan(orderId, "2027-03-10")).status).toBe("defaulted");
    expect(await membership(orderId)).toBe("cancelled");
  });

  it("نقل الباقي معه، ورفض موعد يتجاوز القسط التالي", async () => {
    const orderId = await activePlan();
    const base = target(orderId, "2027-02-01");
    const far = { sequence: 1, dueOn: day("2027-03-12") };
    expect(
      failure(await rescheduleInstallment(db, { ...base, ...far, shiftRest: false })).reason,
    ).toBe("installments.due_on_after_next");
    const next = { sequence: 1, dueOn: day("2027-02-12"), shiftRest: true };
    unwrap(await rescheduleInstallment(db, { ...base, ...next }));
    const { installments } = await plan(orderId, "2027-02-01");
    expect(installments.map(({ dueOn }) => formatPlainDate(dueOn))).toEqual([
      "2027-02-12",
      "2027-03-14",
      "2027-04-13",
    ]);
  });
});

describe("إنهاء الخطة، والرسائل، والفتح", () => {
  it("الإنهاء يلغي الاشتراك باسم الموظف، ثم يُسجَّل الاسترداد من الطلب", async () => {
    const orderId = await activePlan();
    const end = { ...target(orderId, "2027-02-01"), reason: "customer_request" as const };
    unwrap(await endInstallmentPlan(db, end));
    expect((await plan(orderId, "2027-02-01")).status).toBe("cancelled");
    expect(await membership(orderId)).toBe("cancelled");
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: "membership_forfeited" } });
    expect(audit.actor).toBe(`staff:${staffId}`);
    expect(failure(await endInstallmentPlan(db, end)).reason).toBe("installments.plan_closed");
    const refund = { reference: "RF-900", reason: "بطلب العميل" };
    unwrap(await recordFullRefund(db, { ...target(orderId, "2027-02-02"), refund }));
    const { customerId } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(await loadMembershipStandings(db, customerId, on("2027-02-02"))).toHaveLength(1);
  });

  async function dueInReview(reason: string): Promise<string> {
    const orderId = await activePlan();
    await runInstallmentPlans(db, on("2027-02-09"), () => undefined);
    const claim = await claimInstallmentMessage(db, on("2027-02-09"));
    if (claim === null) throw new Error("لا رسالة");
    const failed = { decision: { kind: "review", reason } as const, status: null };
    await finishInstallmentMessage(db, claim, failed, on("2027-02-09"));
    return orderId;
  }

  it("رسالة لم يتأكد وصولها تظهر للمتابعة وتُعاد مرة", async () => {
    const orderId = await dueInReview("timeout");
    expect((await plan(orderId, "2027-02-09")).unconfirmedMessages).toBe(1);
    const again = { ...target(orderId, "2027-02-10"), sequence: 1, kind: "due" as const };
    unwrap(await resendInstallmentMessage(db, again));
    expect((await resendInstallmentMessage(db, again)).ok).toBe(false);
    await dayRun("2027-02-10");
    expect((await plan(orderId, "2027-02-10")).outlook?.stage).toBe("grace");
  });

  it("من أوقف رسائل النادي: مهلته تبدأ من إبلاغ الموظف له، ثم يُجمَّد", async () => {
    const orderId = await dueInReview("opted_out");
    const told = { ...target(orderId, "2027-02-20"), sequence: 1, kind: "due" as const };
    const statusOn = async (date: string) => {
      await runInstallmentPlans(db, on(date), () => undefined);
      return (await plan(orderId, date)).status;
    };
    expect(await statusOn("2027-02-20")).toBe("active");
    unwrap(await confirmInstallmentMessage(db, told));
    expect((await confirmInstallmentMessage(db, told)).ok).toBe(false);
    expect(await statusOn("2027-02-22")).toBe("active");
    expect(await statusOn("2027-02-26")).toBe("suspended");
  });
});
