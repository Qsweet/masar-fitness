import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { formatPlainDate, plainDate } from "@masar/domain";
import {
  claimInstallmentMessage,
  createDb,
  createOrder,
  findInstallmentPlan,
  finishInstallmentMessage,
  loadMembershipStandings,
  markInstallmentPaid,
  markOrderPaid,
  runInstallmentPlans,
  sweepInstallmentMessages,
  type Db,
} from "./index";
import {
  applyProviderSnapshot,
  createPaymentAttempt,
  markAttemptStartFailed,
  markSessionOpened,
} from "./payments";
import { nextUnpaidInstallment } from "./installments/plan-guard";
import { recordFullRefund } from "./orders-admin/record-refund";
import {
  createPlan,
  createTestClub,
  failure,
  installmentOrderInput,
  orderInput,
  paymentSnapshot,
  resetCommerceTables,
  sessionSnapshot,
  setInstallmentsEnabled,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "./test-support";

/** سداد الأقساط ودورتها اليومية (القرار 220، الدفعة 3): 299 ثم 400 × 3 كل 30 يومًا، سماح 3 وتجميد 14. */
const YEAR_PRICE = 149_900;
const PART = 40_000;
const FIRST = 29_900;
const MONTH_PRICE = 43_000;
/** الدفع 2027-01-10 بتوقيت الرياض: الأقساط 2027-02-09 و03-11 و04-10. */
const PAID = new Date("2027-01-10T09:00:00.000Z");
const on = (date: string) => new Date(`${date}T09:00:00.000Z`);

let db: Db;
let clubId: string;
let year: TestProduct;
let month: TestProduct;
let index = 0;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  year = await createPlan(db, clubId, { priceMinor: YEAR_PRICE, durationMonths: 12 });
  month = await createPlan(db, clubId, { priceMinor: MONTH_PRICE, durationMonths: 1 });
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

function paidWith(orderId: string, amountMinor: number, now: Date) {
  const payment = {
    provider: "test_pay",
    providerPaymentId: `pay-${orderId}`,
    amountMinor,
    currency: "SAR",
  };
  return markOrderPaid(db, { orderId, payment, actor: "provider", now });
}

async function activePlan(phone = testPhone((index += 1))) {
  const plan = { clubId, slug: year.slug, priceMinor: YEAR_PRICE };
  const input = await installmentOrderInput(db, plan, phone, { now: PAID });
  const { orderId } = unwrap(await createOrder(db, input));
  unwrap(await paidWith(orderId, FIRST, PAID));
  return { orderId, phone };
}

const start = async (orderId: string, now: Date, installment?: number) =>
  createPaymentAttempt(db, {
    orderId,
    provider: "test_pay",
    providerMode: "test",
    minPaymentMinutes: 1,
    installment: installment ?? (await nextUnpaidInstallment(db, orderId))?.sequence ?? 1,
    now,
  });

/** محاولة قسط كاملة: صفحة تُفتح، ثم لقطة مدفوعة من المزوّد. */
async function payNext(orderId: string, now: Date, amountMinor = PART) {
  const { attempt } = unwrap(await start(orderId, now));
  const providerSessionId = `inv-${attempt.id}`;
  unwrap(
    await markSessionOpened(db, {
      attemptId: attempt.id,
      providerSessionId,
      providerStatus: "open",
      now,
    }),
  );
  const opened = { ...attempt, providerSessionId };
  const snapshot = sessionSnapshot(opened, [paymentSnapshot(opened, "paid", { amountMinor })]);
  const apply = () =>
    applyProviderSnapshot(db, { attemptId: attempt.id, snapshot, now, stuckAlertAfterMs: 60_000 });
  return { attempt, outcome: unwrap(await apply()), apply };
}

const run = (date: string) =>
  runInstallmentPlans(db, on(date), (orderId, error) => {
    throw new Error(orderId, { cause: error });
  });

/** يرسل كل ما في الطابور في ذلك اليوم، ويرجع أنواعه. */
async function sendAll(date: string): Promise<string[]> {
  const sent: string[] = [];
  for (;;) {
    const claim = await claimInstallmentMessage(db, on(date));
    if (claim === null) return sent.toSorted();
    const result = { decision: { kind: "sent" }, status: 200 } as const;
    expect(await finishInstallmentMessage(db, claim, result, on(date))).toBe(true);
    sent.push(`${String(claim.sequence)}:${claim.kind}`);
  }
}

async function dayRun(date: string): Promise<string[]> {
  await run(date);
  return sendAll(date);
}

const planStatus = async (orderId: string) => (await findInstallmentPlan(db, orderId))?.status;

async function standings(orderId: string, date: string) {
  const { customerId } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  const entries = await loadMembershipStandings(db, customerId, on(date));
  return entries.map(({ standing }) => standing.status);
}

describe("سداد القسط", () => {
  it("أقدم قسط بمبلغه، مرة واحدة، وآخرها يُكمل الخطة", async () => {
    const { orderId } = await activePlan();
    const first = await payNext(orderId, on("2027-02-09"));
    expect(first.attempt).toMatchObject({ installmentSequence: 1, amountMinor: PART });
    expect(first.outcome).toMatchObject({ settlement: "paid", paidOrder: null });
    expect(unwrap(await first.apply()).settlement).not.toBe("paid");
    await payNext(orderId, on("2027-02-10"));
    expect(await planStatus(orderId)).toBe("active");
    await payNext(orderId, on("2027-02-11"));
    expect(await planStatus(orderId)).toBe("completed");
    expect(failure(await start(orderId, on("2027-02-12"))).reason).toBe("order.not_payable");
    expect(await sendAll("2027-02-12")).toEqual(["1:paid", "2:paid", "3:paid"]);
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.paidAmountMinor).toBe(FIRST);
  });

  it("صفحة قديمة تعرض قسطًا سُدد أو لم يحن دوره: لا يبدأ دفع غيره", async () => {
    const { orderId } = await activePlan();
    expect(failure(await start(orderId, PAID, 2)).reason).toBe("order.not_payable");
    await payNext(orderId, PAID);
    expect(failure(await start(orderId, PAID, 1)).reason).toBe("order.not_payable");
    unwrap(await start(orderId, PAID, 2));
    expect(failure(await start(orderId, PAID, 1)).reason).toBe("order.not_payable");
  });

  it("الدفعة نفسها تُعاد بلا أثر، ودفعة أخرى للقسط نفسه تُرفض", async () => {
    const { orderId } = await activePlan();
    const now = on("2027-02-09");
    const settle = (providerPaymentId: string) =>
      markInstallmentPaid(db, {
        ...{ orderId, sequence: 1, actor: "provider", now },
        payment: { provider: "test_pay", providerPaymentId, amountMinor: PART, currency: "SAR" },
      });
    expect(unwrap(await settle("p-1")).replayed).toBe(false);
    expect(unwrap(await settle("p-1")).replayed).toBe(true);
    expect(failure(await settle("p-2")).reason).toBe("order.already_paid");
  });

  it("لا استرداد وقسط يُدفع الآن: مال يصل بعده لا يضيع", async () => {
    const { orderId } = await activePlan();
    const now = on("2027-02-09");
    unwrap(await start(orderId, now));
    const refund = { reference: "RF-8", reason: "اختبار" };
    const result = await recordFullRefund(db, {
      ...{ orderId, clubId, refund, now },
      actor: `staff:${clubId}`,
    });
    expect(failure(result).reason).toBe("order.refund_blocked_by_live_installment");
  });

  it("مبلغ غير مبلغ القسط: لا يُسدد وتُفتح حادثة", async () => {
    const { orderId } = await activePlan();
    const { outcome } = await payNext(orderId, on("2027-02-09"), PART - 1);
    expect(outcome.openedIncidents).toEqual(["amount_mismatch"]);
    expect(await db.installment.count({ where: { orderId, paidAt: { not: null } } })).toBe(0);
  });

  it("الاسترداد الكلي بكل ما حُصّل", async () => {
    const { orderId } = await activePlan();
    await payNext(orderId, on("2027-02-09"));
    const refund = { reference: "RF-9", reason: "اختبار" };
    const now = on("2027-02-10");
    unwrap(await recordFullRefund(db, { orderId, clubId, refund, actor: `staff:${clubId}`, now }));
    const row = await db.refund.findFirstOrThrow({ where: { orderId } });
    expect(row.amountMinor).toBe(FIRST + PART);
    expect(await planStatus(orderId)).toBe("cancelled");
  });
});

describe("الدورة اليومية", () => {
  it("رابط يوم الموعد، وتنبيه آخر السماح، ثم تجميد، ثم السداد يعيد الاشتراك", async () => {
    const { orderId } = await activePlan();
    expect(await dayRun("2027-02-08")).toEqual([]);
    expect(await dayRun("2027-02-09")).toEqual(["1:due"]);
    expect(await dayRun("2027-02-09")).toEqual([]);
    expect(await dayRun("2027-02-12")).toEqual(["1:grace_ending"]);
    expect(await standings(orderId, "2027-02-12")).toEqual(["active"]);
    expect(await dayRun("2027-02-13")).toEqual(["1:suspended"]);
    expect(await planStatus(orderId)).toBe("suspended");
    expect(await standings(orderId, "2027-02-13")).toEqual(["frozen"]);
    await payNext(orderId, on("2027-02-20"));
    expect(await planStatus(orderId)).toBe("active");
    expect(await standings(orderId, "2027-02-20")).toEqual(["active"]);
  });

  it("أسبوعان بلا سداد: يُفقد الاشتراك، ولا يُقبل قسط بعده", async () => {
    const { orderId } = await activePlan();
    await dayRun("2027-02-09");
    await dayRun("2027-02-13");
    expect(await dayRun("2027-02-26")).toEqual([]);
    expect(await dayRun("2027-02-27")).toEqual(["1:defaulted"]);
    expect(await planStatus(orderId)).toBe("defaulted");
    expect(await standings(orderId, "2027-02-27")).toEqual(["cancelled"]);
    expect(failure(await start(orderId, on("2027-02-28"))).reason).toBe("order.not_payable");
    expect((await run("2027-03-20")).checked).toBe(0);
  });

  it("رابط لم يُرسل: لا تجميد مهما تأخر", async () => {
    const { orderId } = await activePlan();
    await run("2027-02-09");
    await run("2027-03-30");
    expect(await planStatus(orderId)).toBe("active");
  });

  it("بوابة الرسائل متوقفة أيامًا: رابط القسط يبقى في الطابور والمهلة من يوم إرساله", async () => {
    const { orderId } = await activePlan();
    await run("2027-02-09");
    expect(await sweepInstallmentMessages(db, on("2027-02-15"))).toBe(0);
    expect(await dayRun("2027-02-15")).toEqual(["1:due"]);
    await run("2027-02-18");
    expect(await planStatus(orderId)).toBe("active");
    await run("2027-02-19");
    expect(await planStatus(orderId)).toBe("suspended");
  });

  it("دفعة تجري الآن عند المزوّد تؤجل التجميد والفقدان، ويمضيان إن انتهت بلا مال", async () => {
    const { orderId } = await activePlan();
    const end = async (date: string) => {
      const { attempt } = unwrap(await start(orderId, on(date)));
      await run(date);
      const reason = "provider_unreachable";
      unwrap(await markAttemptStartFailed(db, { attemptId: attempt.id, reason, now: on(date) }));
    };
    await dayRun("2027-02-09");
    await end("2027-02-13");
    expect(await planStatus(orderId)).toBe("active");
    await dayRun("2027-02-13");
    expect(await planStatus(orderId)).toBe("suspended");
    await end("2027-02-27");
    expect(await planStatus(orderId)).toBe("suspended");
    await run("2027-02-27");
    expect(await planStatus(orderId)).toBe("defaulted");
  });
});

describe("التجديد فوق اشتراك مقسَّط", () => {
  it("أيام لم تُدفع لا تنتقل، وما اشتراه كاملًا يبدأ إن فُقد المقسَّط", async () => {
    const { orderId, phone } = await activePlan();
    const now = on("2027-01-20");
    const input = orderInput(month.slug, MONTH_PRICE, { buyer: testBuyer(phone), now });
    const full = unwrap(await createOrder(db, input));
    unwrap(await paidWith(full.orderId, MONTH_PRICE, now));
    expect(await standings(orderId, "2027-01-20")).toEqual(["active", "scheduled"]);
    await dayRun("2027-02-09");
    await dayRun("2027-02-13");
    await dayRun("2027-02-27");
    expect(await standings(orderId, "2027-02-27")).toEqual(["cancelled", "active"]);
    const renewal = await db.membership.findUniqueOrThrow({ where: { orderId: full.orderId } });
    expect(renewal.carriedDays).toBe(0);
    expect(renewal.startsOn?.toISOString().slice(0, 10)).toBe(
      formatPlainDate(plainDate(2027, 2, 27)),
    );
  });
});
