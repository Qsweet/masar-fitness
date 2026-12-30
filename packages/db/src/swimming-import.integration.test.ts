import { randomUUID } from "node:crypto";
import type { HoursSetting } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  listServiceOfferings,
  parseCoachArgs,
  runCoachImport,
  runSwimmingImport,
  SWIMMING_2027,
  type Db,
  type SwimmingImportData,
  type SwimmingImportRun,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  failure,
  testDatabaseUrl,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createServiceProduct, TEST_OPEN_HOURS } from "./test-support/service-fixtures";
import { createTestStaff } from "./test-support/staff-fixtures";

/** القرار 218: باقة السباحة وسعر المشتركين بأمر واحد. المدرب مصطنع. */
const NOW = new Date("2027-01-12T07:00:00Z");
const hours: HoursSetting = TEST_OPEN_HOURS;

let db: Db;
let clubId: string;
let clubSlug: string;
let staffEmail: string;
let data: SwimmingImportData;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  clubSlug = (await db.club.findUniqueOrThrow({ where: { id: clubId } })).slug;
  const { id } = await createTestStaff(db, clubId, { role: "owner" });
  staffEmail = (await db.staffUser.findUniqueOrThrow({ where: { id } })).email;
  data = { ...SWIMMING_2027, slug: `${SWIMMING_2027.slug}-${randomUUID().slice(0, 8)}` };
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function run(over: Partial<SwimmingImportRun> = {}, client = db) {
  const base = { apply: true, servicesEnabled: true, clubSlug, staffEmail, data, now: NOW };
  return runSwimmingImport(client, { ...base, sessionMinutes: "45", ...over });
}

const offerings = () =>
  listServiceOfferings(db, {
    category: "swimming",
    facilityHours: hours,
    termsPublished: true,
    now: new Date(NOW.getTime() + 60_000),
  });

async function importCoach(category = "swimming", minutes = "45") {
  const args = parseCoachArgs({
    coaches: ["مدرب ألف|Coach Alpha|13:00-22:00"],
    category,
    daysOff: "fri",
    minutes,
    seats: "6",
  });
  if (!args.ok) {
    throw new Error(args.errors.join("\n"));
  }
  const base = { apply: true, servicesEnabled: true, clubSlug, staffEmail, now: NOW };
  return runCoachImport(db, { ...base, args: args.value });
}

const counts = async () => [
  await db.product.count({ where: { clubId } }),
  await db.promotion.count({ where: { clubId } }),
];

describe("إدخال باقة السباحة", () => {
  it("الخطة بلا كتابة", async () => {
    const report = unwrap(await run({ apply: false, servicesEnabled: false }));
    expect(report).toMatchObject({ applied: false, action: "create" });
    expect(await counts()).toEqual([0, 0]);
  });

  it("690 للجميع و390 للمشترك، ولا بيع حتى يُدخل المدرب بمواعيده", async () => {
    expect(unwrap(await run()).action).toBe("create");
    expect(await offerings()).toEqual([]);
    expect(unwrap(await importCoach()).slots).toBeGreaterThan(0);
    const [slot] = await db.serviceSlot.findMany({ where: { clubId }, take: 1 });
    expect(slot?.capacity).toBe(6);
    const [offering, ...others] = await offerings();
    expect(others).toEqual([]);
    expect(offering).toMatchObject({
      slug: data.slug,
      price: { amountMinor: 69_000 },
      discount: null,
      memberPrice: { amountMinor: 39_000 },
      terms: {
        category: "swimming",
        package: { kind: "sessions", sessions: 14 },
        validityDays: 30,
        sessionMinutes: 45,
      },
    });
  });

  it("مدرب أُدخل لخدمة أخرى موقوف، ومدة غير مدة الباقة مرفوضة", async () => {
    unwrap(await run());
    expect(failure(await importCoach("swimming", "60")).reason).toBe("coach_import.minutes_differ");
    unwrap(await importCoach("personal-training", "60"));
    expect(unwrap(await importCoach()).coaches[0]?.action).toBe("blocked");
    expect(unwrap(await importCoach("personal-training")).coaches[0]?.action).toBe("done");
  });

  it("إعادته بلا أثر، وتشغيلان معًا يكتبان مرة", async () => {
    const clients = createDbClients(2);
    try {
      const reports = await Promise.all(clients.map((client) => run({}, client)));
      expect(reports.map((report) => unwrap(report).action).toSorted()).toEqual(["create", "done"]);
    } finally {
      await disconnectAll(clients);
    }
    expect(unwrap(await run()).action).toBe("done");
    expect(await counts()).toEqual([1, 1]);
  });

  it("باقة سباحة أنشأها المالك توقفه", async () => {
    await createServiceProduct(db, clubId, 50_000, {
      category: "swimming",
      package: { kind: "sessions", sessions: 6 },
      validityDays: 14,
      sessionMinutes: 45,
      private: false,
    });
    expect(unwrap(await run()).action).toBe("blocked");
    expect(await counts()).toEqual([1, 0]);
  });

  it("سعر مشتركين لا ينزل عن السعر المعلن يلغي كل شيء: لا باقة منشورة بلا عرضها", async () => {
    const wrong = { ...data, memberPriceMinor: data.priceMinor };
    expect((await run({ data: wrong })).ok).toBe(false);
    expect(await counts()).toEqual([0, 0]);
  });

  it("يُرفض بلا مدة الحصة أو والخدمات مغلقة أو بغير مالك نشط", async () => {
    expect(failure(await run({ sessionMinutes: "" })).reason).toBe(
      "service_offer.session_minutes_invalid",
    );
    expect(failure(await run({ servicesEnabled: false })).reason).toBe(
      "swimming_import.services_closed",
    );
    expect((await run({ staffEmail: "nobody@example.test" })).ok).toBe(false);
    expect(await counts()).toEqual([0, 0]);
  });
});
