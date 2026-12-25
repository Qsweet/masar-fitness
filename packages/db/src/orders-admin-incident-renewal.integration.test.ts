import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadMembershipStandings } from "./commerce/membership-read";
import {
  activateScheduledMemberships,
  createDb,
  getOrderDetail,
  resolvePaymentIncident,
  type Db,
} from "./index";
import { createPlan, createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl, unwrap } from "./test-support/commerce-orders";
import { INCIDENT_TIMES, incidentFixtures } from "./test-support/incident-fixtures";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";

/** إغلاق حادثة على اشتراك وبعده تجديد: المستحق يبدأ مع الإغلاق، والمنتظر يبقى لدوره. */
const PRICE = 90_000;
const { firstPaid: FIRST_PAID, renewed: RENEWED, later: LATER } = INCIDENT_TIMES;
const OUTCOMES = ["payment_confirmed", "paid_another_way", "money_returned"] as const;
const PERIOD = {
  status: "active",
  startsOn: new Date("2026-07-20"),
  endsOn: new Date("2026-08-20"),
};

let db: Db;
let clubId: string;
let fixtures: ReturnType<typeof incidentFixtures>;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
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
  await db.$disconnect();
});

const activated = async (now = LATER) =>
  (await activateScheduledMemberships(db, { now })).activated;
const membership = (id: string) => db.membership.findUniqueOrThrow({ where: { id } });

async function standingOn(membershipId: string, day: string) {
  const { customerId } = await membership(membershipId);
  const entries = await loadMembershipStandings(db, customerId, new Date(`${day}T09:00:00Z`));
  return entries.find(({ record }) => record.id === membershipId)?.standing;
}

describe("الحادثة على السابق والتجديد بعده", () => {
  async function reversedPrevious() {
    const previous = await fixtures.buy(FIRST_PAID);
    const target = { ...previous, incidentId: await fixtures.open(previous.orderId) };
    const renewal = await fixtures.buy(RENEWED);
    expect(await membership(renewal.membershipId)).toMatchObject({ status: "scheduled" });
    return { target, renewal };
  }
  const view = async (orderId: string, now: Date) =>
    (await getOrderDetail(db, clubId, orderId, now))?.membership;

  it.each(OUTCOMES)(
    "%s والسابق انتهى: التجديد المستحق تُكتب مدته مع الإغلاق وتنتهي",
    async (outcome) => {
      const { target, renewal } = await reversedPrevious();
      expect((await view(target.orderId, LATER))?.renewal).toEqual({
        startsNow: true,
        shownFrom: { year: 2026, month: 7, day: 16 },
      });
      unwrap(await resolvePaymentIncident(db, fixtures.input(target, outcome)));
      expect(await membership(renewal.membershipId)).toMatchObject(PERIOD);
      expect((await standingOn(renewal.membershipId, "2026-10-01"))?.status).toBe("expired");
      expect(await activated()).toBe(0);
    },
  );

  it("السابق ساري: التجديد ينتظر، ويكتب العامل مدته في دورها", async () => {
    const { target, renewal } = await reversedPrevious();
    const now = new Date("2026-07-10T09:00:00Z");
    const waits = { startsNow: false, shownFrom: null };
    expect((await view(target.orderId, now))?.renewal).toEqual(waits);
    unwrap(await resolvePaymentIncident(db, fixtures.input(target, "payment_confirmed", now)));
    expect((await membership(renewal.membershipId)).startsOn).toBeNull();
    expect(await activated()).toBe(1);
    expect(await membership(renewal.membershipId)).toMatchObject(PERIOD);
  });

  it("تجديد عليه حادثته هو: إغلاق حادثة السابق لا يبدؤه", async () => {
    const { target, renewal } = await reversedPrevious();
    await fixtures.open(renewal.orderId);
    unwrap(await resolvePaymentIncident(db, fixtures.input(target)));
    expect((await membership(renewal.membershipId)).startsOn).toBeNull();
  });

  it("انتقلت أيامه إلى تجديد قبل العكس: يُعرض ذلك، و«رجع المال» لا تغيّر التجديد", async () => {
    const previous = await fixtures.buy(FIRST_PAID);
    const renewal = await fixtures.buy(RENEWED);
    const target = { ...previous, incidentId: await fixtures.open(previous.orderId) };
    const before = await membership(renewal.membershipId);
    expect(before.carriedDays).toBe(10);
    expect(await view(target.orderId, LATER)).toMatchObject({ daysMoved: true, renewal: null });
    unwrap(await resolvePaymentIncident(db, fixtures.input(target, "money_returned")));
    expect(await membership(renewal.membershipId)).toEqual(before);
  });
});
