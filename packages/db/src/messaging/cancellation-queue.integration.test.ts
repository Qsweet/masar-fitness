import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bookServiceSlot,
  cancelServiceSlot,
  claimCancellationEmail,
  type CancellationClaim,
  type Db,
} from "../index";
import { createTestClub, type TestProduct } from "../test-support/commerce-fixtures";
import { createDbClients, disconnectAll, testPhone, unwrap } from "../test-support/commerce-orders";
import { analyzeTable } from "../test-support/planner-stats";
import { resetCommerceTables, truncateSalesState } from "../test-support/reset-database";
import {
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  TEST_OPEN_HOURS,
  TEST_STAFF_ACTOR,
} from "../test-support/service-fixtures";

/** طابور رسائل الإلغاء (القرار 182): مع الإلغاء في معاملة واحدة، وكل صف يُحجز مرة ولو تقادمت الإحصاءات (ENG-093). */
const NOW = new Date("2027-01-10T07:00:00Z");
const STARTS_AT = new Date("2027-01-11T13:00:00Z");
const BUYERS = 8;
const WORKERS = 4;
const TERMS: ServiceOfferTerms = {
  category: "swimming",
  package: { kind: "sessions", sessions: 2 },
  validityDays: 30,
  sessionMinutes: 60,
  private: false,
};

let clients: Db[];
let db: Db;
let clubId: string;
let coachId: string;
let service: TestProduct;

beforeAll(async () => {
  clients = createDbClients(WORKERS);
  const [first] = clients;
  if (first === undefined) throw new Error("no client");
  db = first;
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  service = await createServiceProduct(db, clubId, 10_000, TERMS);
  coachId = await createTestCoach(db, clubId, "swimming", NOW);
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_slots CASCADE`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll(clients);
});

async function bookedSlot(buyers: number): Promise<string> {
  const slot = { clubId, coachId, startsAt: STARTS_AT, capacity: buyers, now: NOW };
  const slotId = await createTestSlot(db, slot);
  for (let index = 0; index < buyers; index += 1) {
    const contact = { customerEmail: `buyer${String(index)}@example.test` };
    const { entitlementId } = await buyService(db, service, testPhone(index), NOW, contact);
    const by = { kind: "staff", actor: TEST_STAFF_ACTOR } as const;
    const booking = { clubId, entitlementId, slotId, by, now: NOW };
    unwrap(await bookServiceSlot(db, { ...booking, facilityHours: TEST_OPEN_HOURS }));
  }
  return slotId;
}

const cancel = (slotId: string) =>
  cancelServiceSlot(db, {
    clubId,
    slotId,
    reason: "coach_unavailable",
    actor: TEST_STAFF_ACTOR,
    now: NOW,
  });

describe("طابور رسائل الإلغاء", () => {
  it("تعذّر كتابة الرسالة يُرجع الإلغاء كله: لا موعد ملغى بلا رسالته", async () => {
    const slotId = await bookedSlot(1);
    await db.$executeRaw`ALTER TABLE service_cancellation_emails
      ADD CONSTRAINT test_refuse CHECK (state <> 'pending')`;
    try {
      await expect(cancel(slotId)).rejects.toThrow();
    } finally {
      await db.$executeRaw`ALTER TABLE service_cancellation_emails DROP CONSTRAINT test_refuse`;
    }
    const slot = await db.serviceSlot.findUniqueOrThrow({
      where: { id: slotId },
      include: { bookings: true },
    });
    expect([slot.status, slot.bookings[0]?.status]).toEqual(["open", "booked"]);
  });

  it("إحصاءات قديمة وعمّال متزامنون: صف واحد لكل حجز، وكل رسالة في يد عامل واحد", async () => {
    await analyzeTable(db, "service_cancellation_emails");
    unwrap(await cancel(await bookedSlot(BUYERS)));
    expect(await claimCancellationEmail(db, NOW)).not.toBeNull();
    expect(await db.serviceCancellationEmail.count({ where: { state: "sending" } })).toBe(1);
    const drained = await Promise.all(
      clients.map(async (client) => {
        const claims: CancellationClaim[] = [];
        for (
          let claim = await claimCancellationEmail(client, NOW);
          claim !== null;
          claim = await claimCancellationEmail(client, NOW)
        ) {
          claims.push(claim);
        }
        return claims;
      }),
    );
    const claims = drained.flat();
    expect(claims).toHaveLength(BUYERS - 1);
    expect(new Set(claims.map((claim) => claim.bookingId)).size).toBe(BUYERS - 1);
  });
});
