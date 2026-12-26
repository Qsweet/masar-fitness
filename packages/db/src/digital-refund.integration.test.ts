import { randomUUID } from "node:crypto";
import { isDigitalEnrollmentActive } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDb,
  DIGITAL_ACCOUNT_SELECT,
  digitalAccountFacts,
  getOrderDetail,
  recordFullRefund,
  REFUND_RECORDED_ACTION,
  resolvePaymentIncident,
  staffActor,
  startDigitalEnrollmentFreeze,
  type Db,
} from "./index";
import {
  createApprovedDigitalProgram,
  createDbClients,
  createTestClub,
  createTestStaff,
  digitalDay,
  digitalPurchases,
  disconnectAll,
  failure,
  refusalReasons,
  resetCommerceTables,
  testDatabaseUrl,
  unwrap,
  type ApprovedDigitalProgram,
} from "./test-support";

/** تسجيل استرداد كلي أُعيد ماله سلفًا (القرار 180، الدفعة 2): يسقط غير المستهلك من مدة الطلب وحده. */
const PRICE = 49_900;
const LONG = 90;
const SHORT = 30;

let db: Db;
let racers: Db[];
let clubId: string;
let otherClubId: string;
let staffId: string;
let long: ApprovedDigitalProgram;
let short: ApprovedDigitalProgram;
const shop = digitalPurchases(() => db);

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  racers = createDbClients(4);
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
  otherClubId = await createTestClub(db);
  long = await createApprovedDigitalProgram(db, clubId, PRICE, { sessions: [] }, LONG);
  short = await createApprovedDigitalProgram(db, clubId, PRICE, { sessions: [] }, SHORT);
  staffId = (await createTestStaff(db, clubId, { role: "manager" })).id;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll([db, ...racers]);
});

const email = () => `${randomUUID()}@example.test`;
const input = (orderId: string, day: number, reference: string = randomUUID()) => ({
  orderId,
  clubId,
  refund: { reference, reason: "أُعيد المبلغ عند المزوّد" },
  actor: staffActor(staffId),
  now: digitalDay(day),
});
const refund = (orderId: string, day: number, client = db) =>
  recordFullRefund(client, input(orderId, day));

/** 90 يومًا من اليوم 0، ثم تجديد 30 يومًا دُفع في اليوم 30: النهاية 120. */
async function renewed() {
  const root = await shop.buy({ offer: long, email: email(), paidDay: 0 });
  const renewal = await shop.buy({
    offer: short,
    email: email(),
    paidDay: 30,
    accountOrderId: root,
  });
  return { root, renewal };
}

async function account(orderId: string) {
  return digitalAccountFacts(
    await db.digitalEnrollment.findUniqueOrThrow({
      where: { orderId },
      select: DIGITAL_ACCOUNT_SELECT,
    }),
  );
}

describe("ما يسقط", () => {
  it("استرداد التجديد يعيد نهاية الأول، ويكتب الاسترداد ووقته وسطر التدقيق", async () => {
    const { root, renewal } = await renewed();
    expect(unwrap(await refund(renewal, 40)).removedMs).toBe(SHORT * 86_400_000);
    expect((await account(root)).expiresAt).toEqual(digitalDay(LONG));
    expect(await db.order.findUniqueOrThrow({ where: { id: renewal } })).toMatchObject({
      status: "refunded",
      refundedAt: digitalDay(40),
    });
    expect(await db.refund.findFirstOrThrow({ where: { orderId: renewal } })).toMatchObject({
      status: "completed",
      amountMinor: PRICE,
      provider: "test",
      completedAt: digitalDay(40),
    });
    const audit = await db.auditLog.findFirstOrThrow({
      where: { entityId: renewal, action: REFUND_RECORDED_ACTION },
    });
    expect(audit).toMatchObject({ fromState: "fulfilled", toState: "refunded" });
    expect(JSON.stringify(audit.data)).not.toContain("المزوّد");
  });

  it("استرداد تجديد بدأ استهلاكه يسقط باقيه وحده", async () => {
    const { root, renewal } = await renewed();
    unwrap(await refund(renewal, 100));
    expect((await account(root)).expiresAt).toEqual(digitalDay(100));
    expect(isDigitalEnrollmentActive(await account(root), digitalDay(100))).toBe(false);
  });

  it("استرداد الأول لا يغلق أيام التجديد: تبدأ كاملة من لحظة الاسترداد", async () => {
    const { root } = await renewed();
    unwrap(await refund(root, 40));
    const facts = await account(root);
    expect(facts.expiresAt).toEqual(digitalDay(70));
    expect(isDigitalEnrollmentActive(facts, digitalDay(69))).toBe(true);
  });

  it("استرداد الأول بعد استهلاكه لا يغيّر شيئًا، واسترداد الاثنين يغلق الوصول", async () => {
    const { root, renewal } = await renewed();
    unwrap(await refund(root, 100));
    expect((await account(root)).expiresAt).toEqual(digitalDay(120));
    unwrap(await refund(renewal, 105));
    expect(isDigitalEnrollmentActive(await account(root), digitalDay(105))).toBe(false);
  });

  it("تجديد بعد استرداد الأول يبدأ من الدفع أو من نهاية ما بقي", async () => {
    const { root } = await renewed();
    unwrap(await refund(root, 40));
    await shop.buy({ offer: short, email: email(), paidDay: 50, accountOrderId: root });
    expect((await account(root)).expiresAt).toEqual(digitalDay(100));
  });

  it("استرداد لحظة الدفع، واسترداد أثناء تجميد", async () => {
    const now = await shop.buy({ offer: long, email: email(), paidDay: 0 });
    unwrap(await refund(now, 0));
    expect(isDigitalEnrollmentActive(await account(now), digitalDay(1))).toBe(false);
    const { root } = await renewed();
    unwrap(
      await startDigitalEnrollmentFreeze(db, {
        orderId: root,
        requestedDays: 14,
        now: digitalDay(40),
      }),
    );
    unwrap(await refund(root, 44));
    // الباقي للتجديد 30 يومًا كاملة بعد نهاية التجميد في اليوم 54
    expect(isDigitalEnrollmentActive(await account(root), digitalDay(83))).toBe(true);
    expect(isDigitalEnrollmentActive(await account(root), digitalDay(84))).toBe(false);
  });

  it("الاسترداد الجزئي لا يسقط يومًا، والكلي بعده يسجّل الباقي من المبلغ", async () => {
    const { root, renewal } = await renewed();
    await db.order.update({ where: { id: renewal }, data: { status: "partially_refunded" } });
    await db.refund.create({
      data: {
        clubId,
        orderId: renewal,
        amountMinor: 9_900,
        status: "completed",
        reason: "جزئي",
        requestedAt: digitalDay(31),
        decidedAt: digitalDay(31),
        completedAt: digitalDay(31),
      },
    });
    expect((await account(root)).expiresAt).toEqual(digitalDay(120));
    expect(isDigitalEnrollmentActive(await account(root), digitalDay(119))).toBe(true);
    unwrap(await refund(renewal, 40));
    const amounts = await db.refund.findMany({ where: { orderId: renewal } });
    expect(amounts.map(({ amountMinor }) => amountMinor).sort()).toEqual([40_000, 9_900].sort());
  });
});

describe("مرة واحدة، ولمن يملك", () => {
  it("متزامنان: واحد يُسجَّل والبقية تُرفض", async () => {
    const { root, renewal } = await renewed();
    const results = await Promise.all(racers.map((racer) => refund(renewal, 40, racer)));
    expect(refusalReasons(results)).toEqual(Array(3).fill("refund.already_recorded"));
    expect((await account(root)).expiresAt).toEqual(digitalDay(LONG));
  });

  it("تجديد واسترداد الأول معًا: المدتان الجديدتان محفوظتان بأي ترتيب", async () => {
    const { root } = await renewed();
    const next = await shop.order({
      offer: short,
      email: email(),
      paidDay: 40,
      accountOrderId: root,
    });
    const [paid, refunded] = await Promise.all([
      shop.settle(next, 40, racers[0]),
      refund(root, 40, racers[1]),
    ]);
    expect([paid.ok, refunded.ok]).toEqual([true, true]);
    expect((await account(root)).expiresAt).toEqual(digitalDay(100));
  });

  it("مرجع مكرر وطلب نادٍ آخر وطلب غير مدفوع مرفوضة بلا كتابة", async () => {
    const { root, renewal } = await renewed();
    unwrap(await recordFullRefund(db, input(renewal, 40, "rf_same")));
    expect(failure(await recordFullRefund(db, input(root, 40, "rf_same"))).reason).toBe(
      "refund.reference_used",
    );
    const foreign = await recordFullRefund(db, { ...input(root, 40), clubId: otherClubId });
    expect(failure(foreign).reason).toBe("order.not_found");
    const unpaid = await shop.order({ offer: short, email: email(), paidDay: 0 });
    expect(failure(await refund(unpaid, 0)).reason).toBe("refund.nothing_paid");
    expect((await account(root)).expiresAt).toEqual(digitalDay(LONG));
  });
});

describe("الحادثة وصفحة الطلب", () => {
  it("«رجع المال» تُغلق بعد التسجيل ولو بقي الحساب مفتوحًا بطلب آخر، وترفض قبله", async () => {
    const { root, renewal } = await renewed();
    const { id: incidentId } = await db.paymentIncident.create({
      data: {
        clubId,
        orderId: renewal,
        kind: "provider_reversed",
        data: {},
        openedAt: digitalDay(35),
      },
    });
    const close = (day: number) =>
      resolvePaymentIncident(db, {
        orderId: renewal,
        incidentId,
        clubId,
        outcome: "money_returned",
        note: "أُعيد المبلغ",
        actor: staffActor(staffId),
        now: digitalDay(day),
      });
    expect(failure(await close(40)).reason).toBe("incident.digital_access_open");
    unwrap(await refund(renewal, 40));
    unwrap(await close(41));
    expect((await getOrderDetail(db, clubId, root, digitalDay(41)))?.digital).toEqual({
      open: true,
      endsAt: digitalDay(LONG),
    });
  });

  it("كل طلب يعرض نهاية مدته هو", async () => {
    const { root, renewal } = await renewed();
    const ends = async (id: string) =>
      (await getOrderDetail(db, clubId, id, digitalDay(35)))?.digital?.endsAt;
    expect(await ends(root)).toEqual(digitalDay(LONG));
    expect(await ends(renewal)).toEqual(digitalDay(LONG + SHORT));
  });
});

describe("سدود القاعدة", () => {
  it("وقت الاسترداد لا يُكتب بلا استرداد ولا يتغير، وصف الاسترداد لا يُمحى", async () => {
    const { root, renewal } = await renewed();
    await expect(
      db.order.update({ where: { id: root }, data: { refundedAt: digitalDay(1) } }),
    ).rejects.toThrow("order_refund_time_immutable");
    unwrap(await refund(renewal, 40));
    await expect(
      db.order.update({ where: { id: renewal }, data: { refundedAt: digitalDay(41) } }),
    ).rejects.toThrow("order_refund_time_immutable");
    await expect(db.digitalPeriodRefund.delete({ where: { orderId: renewal } })).rejects.toThrow(
      "Period refund history is immutable",
    );
  });
});
