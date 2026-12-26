import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bookServiceSlot,
  cancelServiceSlot,
  closeServiceEntitlement,
  createDb,
  createServiceSlot,
  setCoachWeeklyHours,
  type Db,
} from "./index";
import { createTestClub, type TestProduct } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  refusalReasons,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables, truncateSalesState } from "./test-support/reset-database";
import {
  TEST_OPEN_HOURS,
  TEST_STAFF_ACTOR,
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  type PaidService,
} from "./test-support/service-fixtures";

/** القرار 173: السباقات. القيدان على العدّادين والمحفّزات هي السدّ، لا ترتيب الوصول. */
const PRICE = 65_000;
const HOUR_MS = 3_600_000;
const PAID_AT = new Date("2027-01-10T06:00:00Z");
const NOW = new Date("2027-01-10T07:00:00Z");
const RACERS = 8;
const ROUNDS = 5;
const LOCK_WAIT_MS = 300;
const STAFF = { kind: "staff", actor: TEST_STAFF_ACTOR } as const;
const ONE_SESSION: ServiceOfferTerms = {
  category: "swimming",
  package: { kind: "sessions", sessions: 1 },
  validityDays: 14,
  sessionMinutes: 60,
  private: false,
};

let db: Db;
let clients: Db[];
let clubId: string;
let pack: TestProduct;
let coaches: string[];

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  clients = createDbClients(RACERS);
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  pack = await createServiceProduct(db, clubId, PRICE, ONE_SESSION);
  coaches = [];
  for (let index = 0; index < RACERS; index += 1) {
    coaches.push(await createTestCoach(db, clubId, "swimming", PAID_AT));
  }
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_slots CASCADE`;
});

afterAll(async () => {
  await disconnectAll(clients);
  await resetCommerceTables(db);
  await db.$disconnect();
});

function startsIn(hours: number): Date {
  return new Date(NOW.getTime() + hours * HOUR_MS);
}

function slot(coachId: string, hours: number, capacity = 1): Promise<string> {
  return createTestSlot(db, { clubId, coachId, startsAt: startsIn(hours), capacity, now: PAID_AT });
}

function book(client: Db, owner: PaidService, slotId: string) {
  return bookServiceSlot(client, {
    clubId,
    entitlementId: owner.entitlementId,
    slotId,
    by: STAFF,
    facilityHours: TEST_OPEN_HOURS,
    now: NOW,
  });
}

function buyers(count: number): Promise<PaidService[]> {
  return Promise.all(
    Array.from({ length: count }, (_, index) =>
      buyService(db, pack, testPhone(index + 1), PAID_AT),
    ),
  );
}

async function liveBookings(where: { slotId?: string; entitlementId?: string }): Promise<number> {
  return db.serviceBooking.count({ where: { ...where, status: { not: "cancelled" } } });
}

describe("سباقات الحجز", () => {
  it("ثمانية عملاء على موعد بمقعدين: اثنان فقط", async () => {
    const owners = await buyers(RACERS);
    const slotId = await slot(coaches[0] ?? "", 24, 2);
    const results = await Promise.all(
      owners.map((owner, index) => book(clients[index] ?? db, owner, slotId)),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(2);
    expect(new Set(refusalReasons(results))).toEqual(new Set(["booking.slot_full"]));
    expect(await liveBookings({ slotId })).toBe(2);
    const row = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(row.bookedCount).toBe(2);
  });

  it("حق بجلسة واحدة على ثمانية مواعيد في أوقات مختلفة: حجز واحد", async () => {
    const [owner] = await buyers(1);
    if (owner === undefined) throw new Error("لا مشترٍ");
    const slots = await Promise.all(coaches.map((coachId, index) => slot(coachId, 24 + index * 2)));
    const results = await Promise.all(
      slots.map((slotId, index) => book(clients[index] ?? db, owner, slotId)),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(new Set(refusalReasons(results))).toEqual(new Set(["booking.no_sessions_left"]));
    expect(await liveBookings({ entitlementId: owner.entitlementId })).toBe(1);
    const total = await db.serviceSlot.aggregate({ _sum: { bookedCount: true } });
    expect(total._sum.bookedCount).toBe(1);
  });

  it("العميل نفسه بحقّين على موعدين متداخلين عند مدربين: حجز واحد", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await truncateSalesState(db);
      await db.$executeRaw`TRUNCATE service_slots CASCADE`;
      const first = await buyService(db, pack, testPhone(1), PAID_AT);
      const second = await buyService(db, pack, testPhone(1), PAID_AT);
      expect(second.customerId).toBe(first.customerId);
      const a = await slot(coaches[0] ?? "", 24);
      const b = await slot(coaches[1] ?? "", 24);
      const results = await Promise.all([
        book(clients[0] ?? db, first, a),
        book(clients[1] ?? db, second, b),
      ]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(refusalReasons(results)).toEqual(["booking.customer_overlap"]);
    }
  });

  it("موعدان متداخلان للمدرب نفسه معًا: واحد فقط", async () => {
    const coachId = coaches[0] ?? "";
    const create = (client: Db, offsetMinutes: number) =>
      createServiceSlot(client, {
        clubId,
        coachId,
        startsAt: new Date(startsIn(24).getTime() + offsetMinutes * 60_000),
        endsAt: new Date(startsIn(25).getTime() + offsetMinutes * 60_000),
        capacity: 1,
        facilityHours: TEST_OPEN_HOURS,
        actor: TEST_STAFF_ACTOR,
        now: PAID_AT,
      });
    const results = await Promise.all(clients.map((client, index) => create(client, index * 5)));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(new Set(refusalReasons(results))).toEqual(new Set(["slot.coach_overlap"]));
    expect(await db.serviceSlot.count({ where: { coachId, status: "open" } })).toBe(1);
  });

  it("حجز يسابق إلغاء الموعد أو إغلاق الحق: لا مقعد محجوز على ملغى ولا حجز على مغلق", async () => {
    const owners = await buyers(RACERS);
    const slotId = await slot(coaches[0] ?? "", 24, RACERS);
    const closing = owners[0];
    if (closing === undefined) throw new Error("لا مشترٍ");
    const staff = { clubId, actor: TEST_STAFF_ACTOR, now: NOW };
    await Promise.all([
      ...owners.map((owner, index) => book(clients[index] ?? db, owner, slotId)),
      cancelServiceSlot(db, { ...staff, slotId }),
      closeServiceEntitlement(db, { ...staff, orderId: closing.orderId, reason: "refunded" }),
    ]);
    const row = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(row).toMatchObject({ status: "cancelled", bookedCount: 0 });
    expect(await liveBookings({ slotId })).toBe(0);
    const entitlements = await db.serviceEntitlement.findMany();
    expect(entitlements.every((entitlement) => entitlement.sessionsBooked === 0)).toBe(true);
    expect(entitlements.filter((entitlement) => entitlement.status === "closed")).toHaveLength(1);
  });

  it("حجز يُعتمد والإلغاء ينتظر قفل الموعد: العدد المعروض صار قديمًا فلا يُلغى شيء", async () => {
    const [first, second] = await buyers(2);
    if (first === undefined || second === undefined) throw new Error("لا مشترٍ");
    const slotId = await slot(coaches[0] ?? "", 24, 2);
    unwrap(await book(db, first, slotId));
    let cancelling: ReturnType<typeof cancelServiceSlot> | undefined;
    await db.$transaction(async (tx) => {
      const { entitlementId, customerId } = second;
      const times = { createdAt: NOW, updatedAt: NOW };
      await tx.serviceBooking.create({
        data: { clubId, entitlementId, slotId, customerId, category: "swimming", ...times },
      });
      cancelling = cancelServiceSlot(clients[1] ?? db, {
        clubId,
        slotId,
        expectedBookings: 1,
        actor: TEST_STAFF_ACTOR,
        now: NOW,
      });
      await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
    });
    const result = await cancelling;
    expect(result === undefined ? [] : refusalReasons([result])).toEqual(["slot.bookings_changed"]);
    expect(await liveBookings({ slotId })).toBe(2);
  });

  it("مديران يحفظان ساعات المدرب من الصفحة نفسها: الأول يُحفظ، والثاني يُرفض", async () => {
    const coachId = coaches[0] ?? "";
    const { updatedAt } = await db.serviceCoach.findUniqueOrThrow({ where: { id: coachId } });
    const save = (client: Db, startMinute: number) =>
      setCoachWeeklyHours(client, {
        clubId,
        coachId,
        windows: [{ weekday: 1, startMinute, endMinute: 1200 }],
        expectedUpdatedAt: updatedAt,
        actor: TEST_STAFF_ACTOR,
        now: NOW,
      });
    const results = await Promise.all([save(clients[0] ?? db, 480), save(clients[1] ?? db, 600)]);
    expect(refusalReasons(results)).toEqual(["coach.stale_edit"]);
    const hours = await db.serviceCoachHours.findMany({ where: { coachId } });
    expect(hours.map((row) => row.startMinute)).toEqual([results[0].ok ? 480 : 600]);
    const saved = await db.serviceCoach.findUniqueOrThrow({ where: { id: coachId } });
    expect(saved.updatedAt).toEqual(NOW);
  });
});
