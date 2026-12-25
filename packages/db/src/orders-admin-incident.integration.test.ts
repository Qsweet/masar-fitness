import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { IncidentKind, IncidentOutcome } from "@masar/domain";
import { createDb, getOrderDetail, resolvePaymentIncident, staffActor, type Db } from "./index";
import { createPlan, createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  failure,
  testDatabaseUrl,
  unwrap,
} from "./test-support/commerce-orders";
import {
  INCIDENT_NOTE,
  INCIDENT_TIMES,
  incidentFixtures,
  type IncidentTarget,
} from "./test-support/incident-fixtures";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff, type TestStaff } from "./test-support/staff-fixtures";

/** إغلاق الحادثة المعكوسة (ENG-078): مرة واحدة، بلا مال، وبأثر معلن على المدة المحجوزة. */
const PRICE = 90_000;
const { firstPaid: FIRST_PAID, later: LATER } = INCIDENT_TIMES;
const RACERS = 12;
const NOTE = INCIDENT_NOTE;

let db: Db;
let racers: Db[];
let clubId: string;
let otherClubId: string;
let plan: TestProduct;
let staff: TestStaff;
let fixtures: ReturnType<typeof incidentFixtures>;
const buy = (now: Date) => fixtures.buy(now);
const open = (orderId: string, kind?: IncidentKind) => fixtures.open(orderId, kind);
const heldRenewal = () => fixtures.heldRenewal();
const input = (target: IncidentTarget, outcome?: IncidentOutcome) =>
  fixtures.input(target, outcome);

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  racers = createDbClients(4);
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  otherClubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
  staff = await createTestStaff(db, clubId, { role: "manager" });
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

/** كل ما لا يجوز أن يتغير بالإغلاق: الطلب والاشتراكات والدفعات والاسترداد. */
async function moneyState() {
  const [orders, memberships, refunds, manual, wallet] = await Promise.all([
    db.order.findMany({ orderBy: { id: "asc" } }),
    db.membership.findMany({ orderBy: { id: "asc" } }),
    db.refund.count(),
    db.manualPayment.count(),
    db.walletLedgerEntry.count(),
  ]);
  return { orders, memberships, refunds, manual, wallet };
}

describe("resolvePaymentIncident", () => {
  it.each(["payment_confirmed", "paid_another_way"] as const)(
    "%s على اشتراك ساري: الحادثة تُغلق، ولا مال ولا طلب ولا اشتراك يتغير",
    async (outcome) => {
      const bought = await buy(FIRST_PAID);
      const target = { ...bought, incidentId: await open(bought.orderId) };
      const before = await moneyState();
      unwrap(await resolvePaymentIncident(db, input(target, outcome)));
      expect(await moneyState()).toEqual(before);
      const detail = await getOrderDetail(db, clubId, bought.orderId, LATER);
      expect(detail?.incidents).toMatchObject([
        {
          resolvedAt: LATER,
          resolution: `${outcome}: ${NOTE}`,
          resolvedBy: staffActor(staff.id),
        },
      ]);
    },
  );

  it("سطر تدقيق واحد بالمعرّفات والرمز، بلا الملاحظة، ويظهر في خط الطلب الزمني", async () => {
    const target = await heldRenewal();
    unwrap(await resolvePaymentIncident(db, input(target)));
    const rows = await db.auditLog.findMany({ where: { action: "payment_incident_resolved" } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      clubId,
      entityType: "order",
      entityId: target.orderId,
      actor: staffActor(staff.id),
    });
    expect(rows[0]?.data).toEqual({
      incidentId: target.incidentId,
      incidentKind: "provider_reversed",
      incidentOutcome: "payment_confirmed",
    });
    const detail = await getOrderDetail(db, clubId, target.orderId, LATER);
    expect(detail?.timeline.map((row) => row.action)).toContain("payment_incident_resolved");
  });

  it(`${String(RACERS)} إغلاقًا متزامنًا بنتائج مختلفة: واحد يكتب، والباقي يُرفض، وسطر تدقيق واحد`, async () => {
    const bought = await buy(FIRST_PAID);
    const target = { ...bought, incidentId: await open(bought.orderId) };
    const outcomes = ["payment_confirmed", "paid_another_way"] as const;
    const results = await Promise.all(
      Array.from({ length: RACERS }, (_, index) => {
        const client = racers[index % racers.length] ?? db;
        const outcome = outcomes[index % outcomes.length] ?? "payment_confirmed";
        return resolvePaymentIncident(client, input(target, outcome));
      }),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const reasons = results.flatMap((result) => (result.ok ? [] : [result.error.reason]));
    expect(reasons).toEqual(Array.from({ length: RACERS - 1 }, () => "incident.already_resolved"));
    const won = outcomes[results.findIndex((result) => result.ok) % outcomes.length];
    const row = await db.paymentIncident.findUniqueOrThrow({ where: { id: target.incidentId } });
    expect(row.resolution).toBe(`${won ?? ""}: ${NOTE}`);
    const audits = await db.auditLog.findMany({ where: { action: "payment_incident_resolved" } });
    expect(audits).toMatchObject([{ data: { incidentOutcome: won } }]);
  });

  it("إعادة الإغلاق مرفوضة ولا تغيّر النتيجة الأولى", async () => {
    const target = await heldRenewal();
    unwrap(await resolvePaymentIncident(db, input(target)));
    const again = await resolvePaymentIncident(db, input(target, "paid_another_way"));
    expect(failure(again).reason).toBe("incident.already_resolved");
    const row = await db.paymentIncident.findUniqueOrThrow({ where: { id: target.incidentId } });
    expect(row.resolution).toContain("payment_confirmed");
  });

  it("نادٍ آخر، وطلب غير طلب الحادثة، ومعرّف مجهول: غير موجودة", async () => {
    const target = await heldRenewal();
    const { orderId } = await buy(new Date("2026-05-01T09:00:00Z"));
    for (const wrong of [
      { ...input(target), clubId: otherClubId },
      { ...input(target), orderId },
      { ...input(target), incidentId: randomUUID() },
    ]) {
      expect(failure(await resolvePaymentIncident(db, wrong)).reason).toBe("incident.not_found");
    }
    const row = await db.paymentIncident.findUniqueOrThrow({ where: { id: target.incidentId } });
    expect(row.resolvedAt).toBeNull();
  });

  it("نوع آخر لا يُغلق من هنا", async () => {
    const { orderId } = await buy(FIRST_PAID);
    const incidentId = await open(orderId, "amount_mismatch");
    const result = await resolvePaymentIncident(db, input({ orderId, incidentId }));
    expect(failure(result).reason).toBe("incident.kind_not_resolvable");
    expect(await db.auditLog.count({ where: { action: "payment_incident_resolved" } })).toBe(0);
  });
});
