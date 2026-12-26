import { parseSaudiMobile, trialPassCode } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { claimTrialPass, createDb, purgeExpiredLeads, storeContactLead, type Db } from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";

/** الحذف الدوري لطلبات الزوار بعد سنة (قرار المالك 2026-12-25، القرار 162). */
const AT = new Date(Date.UTC(2026, 11, 25, 9, 0));
const parsed = parseSaudiMobile("0551234567");
if (!parsed.ok) {
  throw new Error("جوال اختبار غير صالح");
}
const FIRST = parsed.value;

let db: Db;
let clubA: string;
let clubB: string;

function contact(clubId: string, at: Date) {
  return storeContactLead(db, {
    clubId,
    name: "سارة",
    mobile: null,
    locale: "ar",
    interest: "rehab",
    message: null,
    now: at,
  });
}

function trial(clubId: string, at: Date) {
  return claimTrialPass(db, {
    clubId,
    name: "خالد",
    mobile: FIRST,
    locale: "ar",
    goal: "muscle",
    slot: "morning",
    code: trialPassCode(FIRST),
    now: at,
  });
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubA = await createTestClub(db);
  clubB = await createTestClub(db);
});

beforeEach(async () => {
  await db.leadRequest.deleteMany();
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("الحذف بعد سنة", () => {
  const DAY = 86_400_000;
  const now = new Date(AT.getTime() + 400 * DAY);
  const ago = (days: number) => new Date(now.getTime() - days * DAY);

  it("يحذف ما مضى عليه 365 يومًا في كل الأندية ويُبقي الأحدث، وإعادته بلا أثر", async () => {
    await trial(clubA, ago(366));
    await contact(clubB, ago(365.5));
    const kept = await contact(clubA, ago(364));
    expect(await purgeExpiredLeads(db, { now })).toEqual({ deleted: 2, more: false });
    expect((await db.leadRequest.findMany()).map((row) => row.id)).toEqual([kept.id]);
    expect(await purgeExpiredLeads(db, { now })).toEqual({ deleted: 0, more: false });
    // بعد الحذف يطلب الرقم نفسه من جديد
    expect(await trial(clubA, now)).toMatchObject({ status: "issued" });
  });

  it("محدود في التشغيل الواحد: الأقدم أولًا، والباقي للتشغيل التالي", async () => {
    for (let day = 0; day < 5; day += 1) {
      await contact(clubA, ago(370 + day));
    }
    const first = await purgeExpiredLeads(db, { now, batchSize: 2, maxBatches: 2 });
    expect(first).toEqual({ deleted: 4, more: true });
    const left = await db.leadRequest.findMany();
    expect(left.map((row) => row.createdAt)).toEqual([ago(370)]);
    expect(await purgeExpiredLeads(db, { now, batchSize: 2, maxBatches: 2 })).toEqual({
      deleted: 1,
      more: false,
    });
  });
});
