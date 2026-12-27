import { randomUUID } from "node:crypto";
import type { ServiceOfferTerms, ServicePackageDraft } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bookServiceSlot,
  closeServiceEntitlement,
  createDb,
  createServicePackage,
  findOrderService,
  findServiceEntitlement,
  getServicePackage,
  listCustomerServices,
  updateServicePackage,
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

/** القرار 187: الحصص المجانية جزء من الإجمالي، والحجز والرصيد والإغلاق بالإجمالي وحده. قيم اختبار. */
const PRICE = 70_000;
const HOUR_MS = 3_600_000;
const DAY_HOURS = 24;
const PAID_AT = new Date("2027-01-10T06:00:00Z");
const NOW = new Date("2027-01-10T07:00:00Z");
const LATER = new Date("2027-01-10T08:00:00Z");
const RACERS = 6;
/** مدفوعتان وواحدة مجانية. */
const TOTAL = 3;
const WITH_FREE: ServiceOfferTerms = {
  category: "personal_training",
  package: { kind: "sessions", sessions: TOTAL, freeSessions: 1 },
  validityDays: 30,
  sessionMinutes: 60,
  private: false,
};
const PLAIN: ServiceOfferTerms = { ...WITH_FREE, package: { kind: "sessions", sessions: TOTAL } };

let db: Db;
let clients: Db[];
let clubId: string;
let withFree: TestProduct;
let plain: TestProduct;
let coaches: string[];

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  clients = createDbClients(RACERS);
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  withFree = await createServiceProduct(db, clubId, PRICE, WITH_FREE);
  plain = await createServiceProduct(db, clubId, PRICE, PLAIN);
  coaches = [];
  for (let index = 0; index < RACERS; index += 1) {
    coaches.push(await createTestCoach(db, clubId, "personal_training", PAID_AT));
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

/** موعد واحد في اليوم: قاعدة «حصة واحدة في اليوم» لا تتدخل. */
function slot(day: number, coachId = coaches[0] ?? ""): Promise<string> {
  const startsAt = new Date(NOW.getTime() + day * DAY_HOURS * HOUR_MS);
  return createTestSlot(db, { clubId, coachId, startsAt, now: PAID_AT });
}

function book(client: Db, owner: PaidService, slotId: string) {
  return bookServiceSlot(client, {
    clubId,
    entitlementId: owner.entitlementId,
    slotId,
    by: { kind: "staff", actor: TEST_STAFF_ACTOR },
    facilityHours: TEST_OPEN_HOURS,
    now: NOW,
  });
}

describe("الشراء والحجز بالإجمالي", () => {
  it.each([
    ["فيها مجانية", () => withFree, 1],
    ["بلا مجانية", () => plain, 0],
  ] as const)("باقة %s: اللقطة بما اشتُري، والحجز حتى الإجمالي ولا يزيد", async (_, pack, free) => {
    const owner = await buyService(db, pack(), testPhone(1), PAID_AT);
    const row = await db.serviceEntitlement.findUniqueOrThrow({
      where: { orderId: owner.orderId },
    });
    expect(row).toMatchObject({ sessionsTotal: TOTAL, sessionsFree: free });
    const bought = {
      kind: "sessions",
      sessions: TOTAL,
      ...(free > 0 ? { freeSessions: free } : {}),
    };
    expect((await findOrderService(db, owner.orderId))?.package).toEqual(bought);

    const results = [];
    for (let day = 1; day <= TOTAL + 1; day += 1) {
      results.push(await book(db, owner, await slot(day)));
    }
    expect(results.map((result) => result.ok)).toEqual([true, true, true, false]);
    expect(refusalReasons(results)).toEqual(["booking.no_sessions_left"]);
    const [mine] = await listCustomerServices(
      db,
      { kind: "customer", customerId: owner.customerId },
      NOW,
    );
    expect(mine).toMatchObject({ sessionsTotal: TOTAL, sessionsRemaining: 0, package: bought });

    const closed = unwrap(
      await closeServiceEntitlement(db, {
        clubId,
        orderId: owner.orderId,
        reason: "refunded",
        actor: TEST_STAFF_ACTOR,
        now: NOW,
      }),
    );
    expect(closed.cancelledBookings).toBe(TOTAL);
  });

  it("آخر حصة وستة حجوزات معًا: واحد فقط", async () => {
    const owner = await buyService(db, withFree, testPhone(1), PAID_AT);
    unwrap(await book(db, owner, await slot(1)));
    unwrap(await book(db, owner, await slot(2)));
    const slots = await Promise.all(coaches.map((coachId, index) => slot(index + 3, coachId)));
    const results = await Promise.all(
      slots.map((slotId, index) => book(clients[index] ?? db, owner, slotId)),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(new Set(refusalReasons(results))).toEqual(new Set(["booking.no_sessions_left"]));
    const view = await findServiceEntitlement(db, owner.orderId, NOW);
    expect(view).toMatchObject({ sessionsTotal: TOTAL, sessionsRemaining: 0 });
  });
});

describe("سدود القاعدة", () => {
  it("العدد المجاني لا يُعدَّل على باقة ولا على ما اشتُري", async () => {
    const owner = await buyService(db, withFree, testPhone(1), PAID_AT);
    await expect(
      db.$executeRaw`UPDATE service_offers SET free_sessions = 2 WHERE version_id = ${withFree.versionId}::uuid`,
    ).rejects.toThrow(/service_offer_immutable/);
    await expect(
      db.$executeRaw`UPDATE service_entitlements SET sessions_free = 0 WHERE id = ${owner.entitlementId}::uuid`,
    ).rejects.toThrow(/service_entitlement_snapshot_immutable/);
  });

  it("لا سالب، ولا باقة كلها مجانية، ولا مجاني في باقة الأيام", async () => {
    const version = await db.productVersion.create({
      data: {
        productId: plain.productId,
        priceMinor: PRICE,
        validFrom: new Date("2025-01-01T00:00:00Z"),
        validUntil: new Date("2025-01-02T00:00:00Z"),
      },
    });
    const insert = (sessions: number | null, days: number | null, free: number) =>
      db.$executeRaw`INSERT INTO service_offers
        (version_id, category, sessions, free_sessions, days_per_week, validity_days, session_minutes, private)
        VALUES (${version.id}::uuid, 'swimming', ${sessions}, ${free}, ${days}, 30, 45, false)`;
    for (const [sessions, days, free] of [
      [4, null, -1],
      [4, null, 4],
      [null, 3, 1],
    ] as const) {
      await expect(insert(sessions, days, free)).rejects.toThrow(
        /service_offers_free_sessions_range/,
      );
    }
  });

  it("لقطة لا تطابق المجانية في الباقة تُرفض، ومنها صورة قديمة لا تعرف العمود", async () => {
    const owner = await buyService(db, plain, testPhone(1), PAID_AT);
    await expect(
      db.$executeRaw`INSERT INTO service_entitlements
        (id, club_id, customer_id, order_id, order_item_id, version_id, category, sessions_total,
          validity_days, session_minutes, private, created_at, updated_at)
        SELECT ${randomUUID()}::uuid, club_id, customer_id, order_id, order_item_id,
          ${withFree.versionId}::uuid, category, sessions_total, validity_days, session_minutes,
          private, created_at, updated_at
        FROM service_entitlements WHERE id = ${owner.entitlementId}::uuid`,
    ).rejects.toThrow(/service_entitlement_snapshot_mismatch/);
  });
});

describe("التعديل من اللوحة", () => {
  it("تغيير المجانية وحدها نسخة جديدة، ومن اشترى قبلها على ما اشتراه", async () => {
    const productId = randomUUID();
    const draft: ServicePackageDraft = {
      identity: {
        name: { ar: "باقة", en: "Package" },
        summary: { ar: "وصف", en: "Summary" },
        tier: null,
        sortOrder: 0,
      },
      priceMinor: PRICE,
      terms: WITH_FREE,
    };
    const base = { productId, clubId, actor: TEST_STAFF_ACTOR };
    const slug = `ct-free-${productId.slice(0, 8)}`;
    unwrap(await createServicePackage(db, { ...base, slug, draft, now: PAID_AT }));
    await db.product.update({ where: { id: productId }, data: { status: "active" } });
    const stored = await getServicePackage(db, clubId, productId, NOW);
    expect(stored?.current?.terms).toEqual(WITH_FREE);
    const version = await db.productVersion.findFirstOrThrow({ where: { productId } });
    const product = { ...withFree, productId, slug, versionId: version.id };
    const before = await buyService(db, product, testPhone(1), NOW);

    const edit = { ...base, canChangePublished: true, now: LATER };
    const save = async (terms: ServiceOfferTerms) => {
      const row = await getServicePackage(db, clubId, productId, LATER);
      return unwrap(
        await updateServicePackage(db, {
          ...edit,
          lockToken: row?.lockToken ?? "",
          draft: { ...draft, terms },
        }),
      );
    };
    expect(await save(WITH_FREE)).toEqual({ newVersion: false });
    const twoFree = { kind: "sessions", sessions: TOTAL, freeSessions: 2 } as const;
    expect(await save({ ...WITH_FREE, package: twoFree })).toEqual({ newVersion: true });
    const now = await getServicePackage(db, clubId, productId, LATER);
    expect(now?.current?.terms.package).toEqual(twoFree);
    expect((await findServiceEntitlement(db, before.orderId, LATER))?.package).toEqual(
      WITH_FREE.package,
    );
  });
});
