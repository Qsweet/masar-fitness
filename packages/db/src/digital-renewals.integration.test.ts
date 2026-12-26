import { randomUUID } from "node:crypto";
import { isDigitalEnrollmentActive } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  activeDigitalEnrollmentWhere,
  createDb,
  DIGITAL_ACCOUNT_SELECT,
  digitalAccountFacts,
  endDigitalEnrollmentFreeze,
  ensureTransaction,
  linkLatePurchases,
  recordFullRefund,
  startDigitalEnrollmentFreeze,
  type Db,
} from "./index";
import {
  createApprovedDigitalProgram,
  createDbClients,
  createTestClub,
  digitalDay,
  digitalPurchases,
  disconnectAll,
  resetCommerceTables,
  testDatabaseUrl,
  unwrap,
  type ApprovedDigitalProgram,
  type DigitalPurchase,
} from "./test-support";

/** حساب يلا ستارت الواحد بمدد مدفوعة متتابعة على PostgreSQL حقيقي (القرار 180، الدفعة 2). */
const PRICE = 49_900;
const LONG = 90;
const SHORT = 30;

let db: Db;
let racers: Db[];
let long: ApprovedDigitalProgram;
let short: ApprovedDigitalProgram;
const shop = digitalPurchases(() => db);

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  racers = createDbClients(4);
  await resetCommerceTables(db);
  const club = await createTestClub(db, { membershipStartRule: null });
  long = await createApprovedDigitalProgram(db, club, PRICE, { sessions: [] }, LONG);
  short = await createApprovedDigitalProgram(db, club, PRICE, { sessions: [] }, SHORT);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll([db, ...racers]);
});

const newEmail = () => `${randomUUID()}@example.test`;
const first = (email: string, offer = long) => shop.buy({ offer, email, paidDay: 0 });
const renew = (accountOrderId: string, paidDay: number, more: Partial<DigitalPurchase> = {}) =>
  shop.buy({ offer: short, email: newEmail(), paidDay, accountOrderId, ...more });

async function account(orderId: string) {
  const row = await db.digitalEnrollment.findUniqueOrThrow({
    where: { orderId },
    select: DIGITAL_ACCOUNT_SELECT,
  });
  return digitalAccountFacts(row);
}
const endOf = async (orderId: string) => (await account(orderId)).expiresAt;
const linkLate = (accountId: string, email: string, orderIds: string[], day: number, client = db) =>
  ensureTransaction(client, (tx) =>
    linkLatePurchases(tx, { accountId, email, orderIds, now: digitalDay(day) }),
  );
const freeze = (orderId: string, day: number) =>
  startDigitalEnrollmentFreeze(db, { orderId, requestedDays: 14, now: digitalDay(day) });
const resume = (orderId: string, day: number) =>
  endDigitalEnrollmentFreeze(db, { orderId, now: digitalDay(day) });

describe("تجديد المشترك من حسابه", () => {
  it("المدة تُضاف كاملة بعد ما بقي، وبطول آخر، وتجديدان متتابعان يُحسبان", async () => {
    const root = await first(newEmail());
    await renew(root, 30);
    expect(await endOf(root)).toEqual(digitalDay(LONG + SHORT));
    await renew(root, 30, { offer: long });
    expect(await endOf(root)).toEqual(digitalDay(LONG + SHORT + LONG));
  });

  it("بعد الانتهاء تبدأ من لحظة الدفع", async () => {
    const root = await first(newEmail(), short);
    await renew(root, 50);
    expect(await endOf(root)).toEqual(digitalDay(50 + SHORT));
  });

  it("إعادة إشعار الدفعة لا تضيف المدة مرتين", async () => {
    const root = await first(newEmail());
    const paid = await renew(root, 30);
    expect(unwrap(await shop.settle(paid, 31))).toMatchObject({ replayed: true });
    expect(await endOf(root)).toEqual(digitalDay(LONG + SHORT));
    const audits = await db.auditLog.count({
      where: { entityId: root, action: "online.renewal.linked" },
    });
    expect(audits).toBe(1);
  });

  it("دفعتان في اللحظة نفسها، ومعهما إعادة كل منهما: لا تضيع مدة ولا تتكرر", async () => {
    const root = await first(newEmail());
    const purchase = { offer: short, email: newEmail(), paidDay: 10, accountOrderId: root };
    const orders = [await shop.order(purchase), await shop.order(purchase)];
    const results = await Promise.all(
      racers.map((racer, index) => shop.settle(orders[index % 2] ?? "", 10, racer)),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await endOf(root)).toEqual(digitalDay(LONG + 2 * SHORT));
  });

  it("الاشتراك واحد في العد والوصول، ويكفيه طلب مدفوع واحد", async () => {
    const root = await first(newEmail(), short);
    const paid = await renew(root, 10);
    const active = await db.digitalEnrollment.findMany({
      where: {
        ...activeDigitalEnrollmentWhere(digitalDay(40)),
        orderId: { in: [root, paid] },
      },
    });
    expect(active.map(({ orderId }) => orderId)).toEqual([root]);
    expect(isDigitalEnrollmentActive(await account(root), digitalDay(59))).toBe(true);
    expect(isDigitalEnrollmentActive(await account(root), digitalDay(60))).toBe(false);
  });
});

describe("التجميد", () => {
  it("تجديد أثناء تجميد قائم ثم إغلاقه: المدتان والرصيد كلها محفوظة", async () => {
    const root = await first(newEmail(), short);
    unwrap(await freeze(root, 28));
    await renew(root, 40);
    expect(await endOf(root)).toEqual(digitalDay(60));
    unwrap(await resume(root, 41));
    expect(await endOf(root)).toEqual(digitalDay(73));
  });

  it("تجميد انقضت مدته ولم يُسوَّ يُحسب قبل المدة الجديدة", async () => {
    const root = await first(newEmail(), short);
    unwrap(await freeze(root, 28));
    // النهاية الفعلية 44، والتجديد بعدها بيوم
    await renew(root, 45);
    expect(await endOf(root)).toEqual(digitalDay(75));
  });

  it("تجميد واحد للحساب: لا جديد بالتجديد، ولا على صف التجديد نفسه", async () => {
    const root = await first(newEmail());
    unwrap(await freeze(root, 5));
    unwrap(await resume(root, 8));
    const paid = await renew(root, 10);
    expect(await freeze(root, 12)).toMatchObject({ ok: false });
    await expect(freeze(paid, 12)).rejects.toThrow("One freeze per account");
  });

  it("تجميد استُعمل على شراء ثم رُبط متأخرًا يُحسب للحساب، والقائم يُستأنف عند الربط", async () => {
    const email = newEmail();
    const root = await first(email);
    const late = await shop.buy({ offer: short, email, paidDay: 10 });
    unwrap(await freeze(late, 12));
    expect(await linkLate(root, email, [late], 16)).toEqual([late]);
    expect(await endOf(root)).toEqual(digitalDay(LONG + SHORT + 4));
    expect(await freeze(root, 20)).toMatchObject({ ok: false });
  });
});

describe("الربط المتأخر بعد إثبات البريد", () => {
  it("الشراء بلا جلسة لا يُربط وحده، ثم يُربط بلا يوم ضائع، ومرة واحدة", async () => {
    const email = newEmail();
    const root = await first(email);
    const late = await shop.buy({ offer: short, email, paidDay: 20 });
    expect(await endOf(root)).toEqual(digitalDay(LONG));
    expect(await linkLate(root, email, [late], 45)).toEqual([late]);
    expect(await linkLate(root, email, [late], 46)).toEqual([]);
    expect(await endOf(root)).toEqual(digitalDay(LONG + SHORT));
  });

  it("بريد آخر وشراء سبق هذا الإصدار لا يُربطان", async () => {
    const email = newEmail();
    const root = await first(email);
    const other = await shop.buy({ offer: short, email: newEmail(), paidDay: 5 });
    const legacy = await shop.buy({ offer: short, email, paidDay: 5 });
    await db.digitalRenewal.delete({ where: { orderId: legacy } });
    expect(await linkLate(root, email, [other, legacy, root], 10)).toEqual([]);
    expect(await endOf(root)).toEqual(digitalDay(LONG));
  });

  it("ربطان متزامنان للحساب نفسه: مدة واحدة", async () => {
    const email = newEmail();
    const root = await first(email);
    const late = await shop.buy({ offer: short, email, paidDay: 5 });
    const linked = await Promise.all(
      racers.map((racer) => linkLate(root, email, [late], 10, racer)),
    );
    expect(linked.flat()).toHaveLength(1);
    expect(await endOf(root)).toEqual(digitalDay(LONG + SHORT));
  });
});

describe("سدود القاعدة", () => {
  it("نهاية بلا سبب، وربط بلا تمديد، وفك ربط، وحساب من مستويين: كلها مرفوضة", async () => {
    const root = await first(newEmail());
    const other = await first(newEmail());
    const update = db.digitalEnrollment.update({
      where: { orderId: root },
      data: { expiresAt: digitalDay(500) },
    });
    await expect(update).rejects.toThrow("Granted dates are immutable");
    const linkOnly = db.digitalRenewal.update({
      where: { orderId: other },
      data: { accountOrderId: root, linkedAt: digitalDay(1), extendedMs: 5 },
    });
    await expect(linkOnly).rejects.toThrow("Account end must match its paid periods");
    const paid = await renew(root, 10);
    await expect(db.digitalRenewal.delete({ where: { orderId: paid } })).rejects.toThrow(
      "Linked renewal is immutable",
    );
    await expect(
      shop.order({ offer: short, email: newEmail(), paidDay: 11, accountOrderId: paid }),
    ).rejects.toThrow("Renewal must point to a first enrollment");
  });
});

describe("شراء أقدم يُضاف إلى حساب أحدث منه", () => {
  it("النهاية كما لو رُبط العكس، والتجديد والاسترداد بعده صحيحان", async () => {
    const email = newEmail();
    const older = await shop.buy({ offer: short, email, paidDay: 0 });
    const root = await shop.buy({ offer: long, email, paidDay: 20 });
    expect(await linkLate(root, email, [older], 25)).toEqual([older]);
    expect(await endOf(root)).toEqual(digitalDay(SHORT + LONG));
    await renew(root, 40);
    expect(await endOf(root)).toEqual(digitalDay(SHORT + LONG + SHORT));
    const recorded = await recordFullRefund(db, {
      orderId: root,
      clubId: (await db.order.findUniqueOrThrow({ where: { id: root } })).clubId,
      refund: { reference: randomUUID(), reason: "اختبار" },
      actor: `staff:${randomUUID()}`,
      now: digitalDay(60),
    });
    // بدأت مدة الحساب في 30 واستُهلك منها 30، فسقط باقيها وبقي التجديد كاملًا
    expect(unwrap(recorded).removedMs).toBe((LONG - 30) * 86_400_000);
    expect(await endOf(root)).toEqual(digitalDay(60 + SHORT));
    expect(isDigitalEnrollmentActive(await account(root), digitalDay(61))).toBe(true);
  });
});

describe("وقت الاسترداد", () => {
  it("حالة «مسترد» بلا وقت مرفوضة، فلا يصير الاسترداد غير قابل للتسجيل", async () => {
    const root = await first(newEmail());
    const direct = db.$executeRaw`UPDATE orders SET status = 'refunded' WHERE id = ${root}::uuid`;
    await expect(direct).rejects.toThrow("order_refund_time_required");
  });
});
