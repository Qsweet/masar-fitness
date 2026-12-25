import type { IncidentOutcome, PlainDate } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadMembershipStandings } from "./commerce/membership-read";
import {
  activateScheduledMemberships,
  createDb,
  createOrder,
  getOrderDetail,
  markOrderPaid,
  resolvePaymentIncident,
  type Db,
} from "./index";
import { createPlan, createTestClub } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  failure,
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import {
  createApprovedDigitalProgram,
  TEST_DIGITAL_ACCESS_DAYS,
} from "./test-support/digital-fixtures";
import { INCIDENT_TIMES, incidentFixtures } from "./test-support/incident-fixtures";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";

/** أثر إغلاق الحادثة على حق العميل: المدة المحجوزة تُكتب معه بلا عامل، ومن رجع ماله لا يأخذ أيامًا. */
const PRICE = 90_000;
const { firstPaid: FIRST_PAID, renewed: RENEWED, later: LATER } = INCIDENT_TIMES;
const RACERS = 50;
const WORKER_EVERY = 5;
const DAY_MS = 86_400_000;
const CONFIRMING = ["payment_confirmed", "paid_another_way"] as const;

let db: Db;
let racers: Db[];
let clubId: string;
let fixtures: ReturnType<typeof incidentFixtures>;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  racers = createDbClients(4);
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  const plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
  const staff = await createTestStaff(db, clubId, { role: "manager" });
  fixtures = incidentFixtures({ db, clubId, plan, priceMinor: PRICE, staffId: staff.id });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE audit_logs, memberships, payment_incidents, order_discounts, order_items, orders,
      customers CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll([db, ...racers]);
});

const activated = async (now = LATER) =>
  (await activateScheduledMemberships(db, { now })).activated;
const membership = (id: string) => db.membership.findUniqueOrThrow({ where: { id } });
const audits = (action: string) => db.auditLog.count({ where: { action } });
const isOpen = async (id: string) =>
  (await db.paymentIncident.findUniqueOrThrow({ where: { id } })).resolvedAt === null;

async function standingOn(membershipId: string, day: string) {
  const { customerId } = await membership(membershipId);
  const entries = await loadMembershipStandings(db, customerId, new Date(`${day}T09:00:00Z`));
  return entries.find(({ record }) => record.id === membershipId)?.standing;
}

/** ينتظر حتى تقف جلسة على قفل، أو ينتهي العمل بلا انتظار. */
async function waitForLockOrEnd(ended: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100 && !ended(); attempt += 1) {
    const [row] = await db.$queryRaw<{ waiting: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock') AS waiting`;
    if (row?.waiting === true) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const PERIOD = {
  status: "active",
  startsOn: new Date("2026-07-20T00:00:00Z"),
  endsOn: new Date("2026-08-20T00:00:00Z"),
};

describe("مدة تحجزها الحادثة تُكتب مع الإغلاق", () => {
  it.each(CONFIRMING)("%s بلا عامل: تاريخان ثابتان، وتنتهي بعد مدتها", async (outcome) => {
    const target = await fixtures.heldRenewal();
    unwrap(await resolvePaymentIncident(db, fixtures.input(target, outcome)));
    expect(await membership(target.membershipId)).toMatchObject(PERIOD);
    expect((await standingOn(target.membershipId, "2026-08-19"))?.status).toBe("active");
    for (const day of ["2026-08-20", "2026-12-01", "2027-06-01"]) {
      expect((await standingOn(target.membershipId, day))?.status).toBe("expired");
    }
    expect(await activated()).toBe(0);
    expect(await audits("membership_activated")).toBe(1);
  });

  it(`${String(RACERS)} إغلاقًا وتشغيلًا للعامل معًا: إغلاق واحد وتفعيل واحد`, async () => {
    const target = await fixtures.heldRenewal();
    const resolutions: ReturnType<typeof resolvePaymentIncident>[] = [];
    const runs: ReturnType<typeof activateScheduledMemberships>[] = [];
    for (let index = 0; index < RACERS; index += 1) {
      const client = racers[index % racers.length] ?? db;
      if (index % WORKER_EVERY === 0) {
        runs.push(activateScheduledMemberships(client, { now: LATER }));
      } else {
        resolutions.push(resolvePaymentIncident(client, fixtures.input(target)));
      }
    }
    const results = await Promise.all(resolutions);
    expect((await Promise.all(runs)).every(({ failed }) => failed === 0)).toBe(true);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await membership(target.membershipId)).toMatchObject(PERIOD);
    expect(await audits("payment_incident_resolved")).toBe(1);
    expect(await audits("membership_activated")).toBe(1);
  });

  it("السابق ما زال ساريًا: الإغلاق لا يبدأ المدة، ويبدؤها العامل في دورها", async () => {
    const target = await fixtures.heldRenewal();
    const early = new Date("2026-07-10T09:00:00Z");
    const before = await membership(target.membershipId);
    unwrap(await resolvePaymentIncident(db, fixtures.input(target, "payment_confirmed", early)));
    expect(await membership(target.membershipId)).toEqual(before);
    expect(await activated(early)).toBe(0);
    expect(await activated()).toBe(1);
  });

  it("حادثتان على الطلب: إغلاق واحدة لا يحرر المدة، والثانية تكتبها", async () => {
    const target = await fixtures.heldRenewal();
    const incidentId = await fixtures.open(target.orderId, "provider_reversed", target.attemptId);
    unwrap(await resolvePaymentIncident(db, fixtures.input(target)));
    expect((await membership(target.membershipId)).startsOn).toBeNull();
    unwrap(await resolvePaymentIncident(db, fixtures.input({ ...target, incidentId })));
    expect(await membership(target.membershipId)).toMatchObject(PERIOD);
  });

  it("صف العميل مقفول في معاملة أخرى: الإغلاق ينتظر ثم يفعّل، ولا يتخطى", async () => {
    const target = await fixtures.heldRenewal();
    const [holder, closer] = racers;
    if (holder === undefined || closer === undefined) throw new Error("no client");
    let closed = false;
    const closing = await holder.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id::text FROM customers FOR UPDATE`;
      const running = resolvePaymentIncident(closer, fixtures.input(target)).then((result) => {
        closed = true;
        return result;
      });
      await waitForLockOrEnd(() => closed);
      // كائن لا وعد: إرجاع الوعد نفسه ينتظره داخل المعاملة التي يحجزها
      return { running, closedWhileHeld: closed };
    });
    expect(closing.closedWhileHeld).toBe(false);
    unwrap(await closing.running);
    expect(await membership(target.membershipId)).toMatchObject(PERIOD);
  });

  it.each([
    ["آخر ثانية من يوم الرياض", "2026-07-20T20:59:59Z", "2026-07-20", "2026-08-20"],
    ["منتصف ليل الرياض", "2026-07-20T21:00:00Z", "2026-07-21", "2026-08-21"],
    ["يوم 31 إلى شهر من 30", "2026-08-31T09:00:00Z", "2026-08-31", "2026-09-30"],
    ["31 يناير إلى فبراير", "2027-01-31T09:00:00Z", "2027-01-31", "2027-02-28"],
  ])("%s: تاريخا المدة، والعامل بعده لا يغيّرهما", async (_label, instant, starts, ends) => {
    const target = await fixtures.heldRenewal();
    const now = new Date(instant);
    unwrap(await resolvePaymentIncident(db, fixtures.input(target, "payment_confirmed", now)));
    const written = await membership(target.membershipId);
    expect(written).toMatchObject({ startsOn: new Date(starts), endsOn: new Date(ends) });
    expect(await activated(now)).toBe(0);
    expect(await membership(target.membershipId)).toEqual(written);
  });

  it("ظهر ساريًا للعميل قبل الإغلاق: التفصيل يعرض التاريخين اللذين ظهر فيهما", async () => {
    const target = await fixtures.heldRenewal();
    const closing = new Date("2026-09-01T09:00:00Z");
    const detail = await getOrderDetail(db, clubId, target.orderId, closing);
    const day = (year: number, month: number, date: number): PlainDate => ({
      year,
      month,
      day: date,
    });
    expect(detail?.membership?.release).toEqual({
      startsNow: true,
      shown: { from: day(2026, 7, 16), to: day(2026, 8, 15) },
    });
    unwrap(await resolvePaymentIncident(db, fixtures.input(target, "payment_confirmed", closing)));
    expect(await membership(target.membershipId)).toMatchObject({
      startsOn: new Date("2026-09-01T00:00:00Z"),
      endsOn: new Date("2026-10-01T00:00:00Z"),
    });
  });
});

describe("«رجع المال» والحق ما زال قائمًا: مرفوضة والحادثة تبقى مفتوحة", () => {
  async function expectRefused(
    target: Parameters<typeof fixtures.input>[0],
    reason: string,
    now = RENEWED,
  ) {
    const input = fixtures.input(target, "money_returned", now);
    expect(failure(await resolvePaymentIncident(db, input)).reason).toBe(reason);
    expect(await isOpen(target.incidentId)).toBe(true);
    expect(await audits("payment_incident_resolved")).toBe(0);
  }

  it("مجدول: لا يُفعَّل", async () => {
    const target = await fixtures.heldRenewal();
    await expectRefused(target, "incident.would_start_membership", LATER);
    expect(await activated()).toBe(0);
  });

  it("ساري: لا تنتقل أيامه إلى التجديد", async () => {
    const bought = await fixtures.buy(FIRST_PAID);
    const target = { ...bought, incidentId: await fixtures.open(bought.orderId) };
    await expectRefused(target, "incident.membership_still_open");
    const renewal = await membership((await fixtures.buy(RENEWED)).membershipId);
    expect(renewal).toMatchObject({ status: "scheduled", carriedDays: 0 });
  });

  it("مجمَّد: مرفوضة كالساري", async () => {
    const bought = await fixtures.buy(FIRST_PAID);
    const target = { ...bought, incidentId: await fixtures.open(bought.orderId) };
    await db.$executeRaw`UPDATE memberships SET status = 'frozen'`;
    await expectRefused(target, "incident.membership_still_open");
  });

  it("انتهت مدته: مقبولة، ولا يتغير الاشتراك", async () => {
    const bought = await fixtures.buy(FIRST_PAID);
    const target = { ...bought, incidentId: await fixtures.open(bought.orderId) };
    const before = await membership(bought.membershipId);
    unwrap(await resolvePaymentIncident(db, fixtures.input(target, "money_returned")));
    expect(await membership(bought.membershipId)).toEqual(before);
  });

  it("يلا ستارت: مرفوضة ما دام الوصول مفتوحًا، ومقبولة بعد نهايته", async () => {
    const { program, checkout } = await createApprovedDigitalProgram(db, clubId, PRICE);
    const buyer = testBuyer(testPhone(1));
    const order = orderInput(program.slug, PRICE, { now: FIRST_PAID, buyer, digital: checkout });
    const { orderId } = unwrap(await createOrder(db, order));
    const payment = {
      provider: "test_pay",
      providerPaymentId: "digital-1",
      amountMinor: PRICE,
      currency: "SAR",
    };
    unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: FIRST_PAID }));
    const target = { orderId, incidentId: await fixtures.open(orderId) };
    const endsAt = new Date(FIRST_PAID.getTime() + TEST_DIGITAL_ACCESS_DAYS * DAY_MS);
    const detail = await getOrderDetail(db, clubId, orderId, RENEWED);
    expect(detail).toMatchObject({ membership: null, digital: { open: true, endsAt } });
    await expectRefused(target, "incident.digital_access_open");
    expect((await getOrderDetail(db, clubId, orderId, endsAt))?.digital?.open).toBe(false);
    const outcome: IncidentOutcome = "money_returned";
    unwrap(await resolvePaymentIncident(db, fixtures.input(target, outcome, endsAt)));
  });
});
