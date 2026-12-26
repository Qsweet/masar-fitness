import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  activateScheduledMemberships,
  countExpiringMemberships,
  createDb,
  createOrder,
  getCustomerDetail,
  loadMembershipStandings,
  markOrderPaid,
  reportScheduledMemberships,
  type Db,
} from "./index";
import { createPlan, createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { legacyRenewal } from "./test-support/legacy-renewal";
import { resetCommerceTables } from "./test-support/reset-database";

/** التجديد من يوم الدفع بأيام السابق (قرار المالك 2026-12-23، القرار 143)، والمال المسترد والمعكوس. */
const PRICE = 90_000;
/** شهر من 16 يونيو إلى 16 يوليو 2026 (حدّ غير مشمول) بتوقيت الرياض. */
const FIRST_PAID = new Date("2026-06-15T21:30:00Z");
const TEN_LEFT = new Date("2026-07-06T09:00:00Z");
const LATER = new Date("2026-07-20T09:00:00Z");

let db: Db;
let clubId: string;
let month: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  month = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE audit_logs, memberships, payment_incidents, order_discounts, order_items, orders,
      customers CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function order(now: Date, plan = month): Promise<string> {
  const input = orderInput(plan.slug, PRICE, { now, buyer: testBuyer(testPhone(1)) });
  return unwrap(await createOrder(db, input)).orderId;
}

async function pay(orderId: string, now: Date, client = db): Promise<string> {
  const payment = {
    provider: "test_pay",
    providerPaymentId: randomUUID(),
    amountMinor: PRICE,
    currency: "SAR",
  };
  const paid = unwrap(await markOrderPaid(client, { orderId, payment, actor: "provider", now }));
  return paid.membershipId ?? "";
}

const buy = async (now: Date, plan = month) => pay(await order(now, plan), now);

async function stored(id: string) {
  const rows = await db.$queryRaw<{ row: string }[]>`
    SELECT concat_ws(' ', status, starts_on, ends_on, carried_days, closed_on) AS row
    FROM memberships WHERE id = ${id}::uuid`;
  return rows[0]?.row;
}

const customerOf = async (id: string) =>
  (await db.membership.findUniqueOrThrow({ where: { id } })).customerId;

/** حادثة `provider_reversed` كما يفتحها تحقق الدفع: الطلب يبقى كما هو. */
async function reverse(membershipId: string): Promise<string> {
  const { orderId } = await db.membership.findUniqueOrThrow({ where: { id: membershipId } });
  const incident = await db.paymentIncident.create({
    data: {
      id: randomUUID(),
      clubId,
      orderId,
      kind: "provider_reversed",
      data: {},
      openedAt: LATER,
    },
  });
  return incident.id;
}

async function refund(membershipId: string): Promise<void> {
  await db.$executeRaw`
    UPDATE orders SET status = 'refunded', refunded_at = now()
    WHERE id = (SELECT order_id FROM memberships WHERE id = ${membershipId}::uuid)`;
}

describe("تسوية التجديد", () => {
  it("بقي 10 أيام واشترى شهرًا: يبدأ يوم الدفع وينتهي بعد شهر و10 أيام، والسابق يُغلق بتدقيقه", async () => {
    const first = await buy(FIRST_PAID);
    const renewal = await buy(TEN_LEFT);
    expect(await stored(first)).toBe("expired 2026-06-16 2026-07-16 0 2026-07-06");
    expect(await stored(renewal)).toBe("active 2026-07-06 2026-08-16 10");
    const audit = (entityId: string, action: string) =>
      db.auditLog.findMany({ where: { entityId, action } });
    expect(await audit(first, "membership_closed_by_renewal")).toMatchObject([
      {
        fromState: "active",
        toState: "expired",
        actor: "system",
        data: { closedOn: "2026-07-06", endsOn: "2026-07-16", renewalId: renewal },
      },
    ]);
    expect(await audit(renewal, "membership_created")).toMatchObject([
      {
        toState: "active",
        data: { startsOn: "2026-07-06", endsOn: "2026-08-16", carriedDays: 10 },
      },
    ]);
  });

  it.each([
    ["آخر لحظة من آخر يوم بتوقيت الرياض", "2026-07-15T20:59:59.999Z", "2026-07-15 2026-08-16 1"],
    ["منتصف ليل الرياض: انتهى السابق", "2026-07-15T21:00:00Z", "2026-07-16 2026-08-16 0"],
  ])("%s", async (_label, instant, expected) => {
    await buy(FIRST_PAID);
    expect(await stored(await buy(new Date(instant)))).toBe(`active ${expected}`);
  });

  it("تجديد فوق تجديد: المرحَّل سابقًا يُرحَّل ثانية ولا يضيع يوم", async () => {
    await buy(FIRST_PAID);
    await buy(TEN_LEFT);
    const third = await buy(LATER);
    // 16 أغسطس ناقص 20 يوليو = 27 يومًا
    expect(await stored(third)).toBe("active 2026-07-20 2026-09-16 27");
  });

  it("باقة أخرى: الأيام المتبقية أيام على الباقة الجديدة", async () => {
    const quarter = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 });
    await buy(FIRST_PAID);
    expect(await stored(await buy(TEN_LEFT, quarter))).toBe("active 2026-07-06 2026-10-16 10");
  });

  it("دفعتان متزامنتان: ساري واحد، ولا يوم ضائع", async () => {
    const first = await buy(FIRST_PAID);
    const orders = [await order(TEN_LEFT), await order(TEN_LEFT)];
    const clients = createDbClients(2);
    try {
      await Promise.all(clients.map((client, index) => pay(orders[index] ?? "", TEN_LEFT, client)));
    } finally {
      await disconnectAll(clients);
    }
    const customerId = await customerOf(first);
    const active = await db.membership.findMany({ where: { customerId, status: "active" } });
    // شهر من 6 يوليو + 10 أيام = 16 أغسطس (41 يومًا)، ثم شهر + 41 يومًا
    expect(active.map((row) => row.endsOn?.toISOString().slice(0, 10))).toEqual(["2026-09-16"]);
  });

  it("السابق المجمَّد: لا يبدأ ولا يُغلق السابق، ويظهر للمراجعة", async () => {
    const first = await buy(FIRST_PAID);
    await db.$executeRaw`UPDATE memberships SET status = 'frozen' WHERE id = ${first}::uuid`;
    const renewal = await buy(TEN_LEFT);
    expect(await stored(renewal)).toBe("scheduled 0");
    expect(await stored(first)).toBe("frozen 2026-06-16 2026-07-16 0");
    expect((await activateScheduledMemberships(db, { now: LATER })).activated).toBe(0);
    expect(await reportScheduledMemberships(db, LATER)).toMatchObject([
      { state: "review", hold: "frozen" },
    ]);
  });

  it("السابق عليه عكس مفتوح: التجديد ينتظر المراجعة ولا يُغلق شيء", async () => {
    const first = await buy(FIRST_PAID);
    await reverse(first);
    expect(await stored(await buy(TEN_LEFT))).toBe("scheduled 0");
    expect(await stored(first)).toBe("active 2026-06-16 2026-07-16 0");
  });

  it("عالق قديم مستحق: الشراء الجديد يبدأ، والعالق يبقى ويأخذ مدته كاملة بعده", async () => {
    await buy(FIRST_PAID);
    const stuck = await legacyRenewal(db, () => buy(TEN_LEFT));
    const fresh = await buy(LATER);
    expect(await stored(fresh)).toBe("active 2026-07-20 2026-08-20 0");
    expect((await activateScheduledMemberships(db, { now: LATER })).activated).toBe(0);
    await activateScheduledMemberships(db, { now: new Date("2026-08-19T21:00:00Z") });
    expect(await stored(stuck)).toBe("active 2026-08-20 2026-09-20 0");
  });
});

describe("مال مسترد أو معكوس على تجديد عالق", () => {
  async function stuckRenewal(): Promise<string> {
    await buy(FIRST_PAID);
    return legacyRenewal(db, () => buy(TEN_LEFT));
  }

  it("المسترد: لا يُقرأ ساريًا ولا يفعّله العامل، ويظهر للمراجعة", async () => {
    const renewal = await stuckRenewal();
    await refund(renewal);
    const entries = await loadMembershipStandings(db, await customerOf(renewal), LATER);
    expect(entries.map(({ standing }) => standing.status)).toEqual(["expired", "cancelled"]);
    expect(await activateScheduledMemberships(db, { now: LATER })).toEqual({
      activated: 0,
      failed: 0,
    });
    expect(await stored(renewal)).toBe("scheduled 0");
    expect(await reportScheduledMemberships(db, LATER)).toMatchObject([
      { state: "review", hold: "refunded" },
    ]);
  });

  it("المعكوس: يتخطاه العامل ما دامت الحادثة مفتوحة، ويفعّله بعد حلها", async () => {
    const renewal = await stuckRenewal();
    const incident = await reverse(renewal);
    expect((await activateScheduledMemberships(db, { now: LATER })).activated).toBe(0);
    expect(await reportScheduledMemberships(db, LATER)).toMatchObject([
      { state: "review", hold: "reversal" },
    ]);
    const detail = await getCustomerDetail(db, clubId, await customerOf(renewal), LATER);
    const shown = detail?.memberships.find((item) => item.id === renewal);
    expect(shown).toMatchObject({ status: "active", hold: "reversal", startsOn: null });
    await db.paymentIncident.update({
      where: { id: incident },
      data: { resolvedAt: LATER, resolution: "test", resolvedBy: "test" },
    });
    expect((await activateScheduledMemberships(db, { now: LATER })).activated).toBe(1);
    expect(await stored(renewal)).toBe("active 2026-07-20 2026-08-20 0");
  });
});

describe("رادار التجديد", () => {
  it("يعدّ الساري القريب نهايته وحده: لا المنتهي ولا المُغلق ولا المسترد", async () => {
    const count = (now: Date) => countExpiringMemberships(db, clubId, now, 14);
    const first = await buy(FIRST_PAID);
    expect(await count(new Date("2026-07-01T20:59:59Z"))).toBe(0);
    expect(await count(new Date("2026-07-01T21:00:00Z"))).toBe(1);
    expect(await count(new Date("2026-07-15T20:59:59Z"))).toBe(1);
    expect(await count(new Date("2026-07-15T21:00:00Z"))).toBe(0);
    await buy(TEN_LEFT);
    expect(await count(TEN_LEFT)).toBe(0);
    expect(await stored(first)).toContain("expired");
    const renewal = await db.membership.findFirstOrThrow({ where: { status: "active" } });
    expect(await count(new Date("2026-08-10T09:00:00Z"))).toBe(1);
    await refund(renewal.id);
    expect(await count(new Date("2026-08-10T09:00:00Z"))).toBe(0);
  });
});

describe("قيود القاعدة", () => {
  it("الأيام المرحَّلة ويوم الإغلاق لا يتغيران بعد كتابتهما، ولا إغلاق لساري", async () => {
    const first = await buy(FIRST_PAID);
    const renewal = await buy(TEN_LEFT);
    const run = (sql: string, id: string) => db.$executeRawUnsafe(`${sql} WHERE id = '${id}'`);
    await expect(
      run("UPDATE memberships SET carried_days = 11, ends_on = ends_on + 1", renewal),
    ).rejects.toThrow("membership_terms_immutable");
    await expect(run("UPDATE memberships SET closed_on = NULL", first)).rejects.toThrow(
      "membership_terms_immutable",
    );
    await expect(run("UPDATE memberships SET closed_on = starts_on", renewal)).rejects.toThrow(
      "memberships_closed_state",
    );
  });
});
