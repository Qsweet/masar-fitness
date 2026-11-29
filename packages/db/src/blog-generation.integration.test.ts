import { DEFAULT_GENERATION_SETTINGS } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  generationSpendSince,
  listGenerationRuns,
  loadGenerationSettings,
  saveGenerationSettings,
  type Db,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff, type TestStaff } from "./test-support/staff-fixtures";

/** خط التوليد الخامل (القرار 125): السقف والوتيرة والإنفاق من الدورات، بسنتات صحيحة. */
let db: Db;
let clubId: string;
let owner: TestStaff;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  owner = await createTestStaff(db, clubId, { role: "owner" });
});

describe("إعدادات خط التوليد", () => {
  it("الافتراضي بلا صف، والحفظ يُكتب ويُدقَّق", async () => {
    expect(await loadGenerationSettings(db, clubId)).toEqual(DEFAULT_GENERATION_SETTINGS);
    const saved = await saveGenerationSettings(db, {
      clubId,
      staffId: owner.id,
      settings: { monthlyCapCents: 9_000, weeklyCadence: 2, includeEnglish: true },
      now: new Date(),
    });
    expect(saved.ok).toBe(true);
    expect(await loadGenerationSettings(db, clubId)).toEqual({
      monthlyCapCents: 9_000,
      weeklyCadence: 2,
      includeEnglish: true,
    });
    expect(
      await db.auditLog.count({ where: { clubId, action: "generation_settings_updated" } }),
    ).toBe(1);
  });

  it("السقف لا يتجاوز الميزانية والوتيرة 1–7، في المجال وفي القاعدة", async () => {
    const over = await saveGenerationSettings(db, {
      clubId,
      staffId: owner.id,
      settings: { monthlyCapCents: 15_001, weeklyCadence: 3, includeEnglish: false },
      now: new Date(),
    });
    expect(over.ok ? null : over.error.field).toBe("cap");
    await expect(
      db.contentGenerationSettings.create({
        data: {
          clubId,
          monthlyCapCents: 20_000,
          weeklyCadence: 3,
          updatedBy: owner.id,
          updatedAt: new Date(),
        },
      }),
    ).rejects.toThrow(/content_generation_settings_cap_range/);
  });

  it("الإنفاق منذ بداية الشهر، والسجل الأحدث أولًا", async () => {
    const since = new Date("2026-11-30T21:00:00Z");
    for (const [startedAt, costCents] of [
      ["2026-11-30T20:00:00Z", 500],
      ["2026-12-01T08:00:00Z", 320],
      ["2026-12-02T08:00:00Z", 280],
    ] as const) {
      await db.contentGenerationRun.create({
        data: { clubId, status: "succeeded", costCents, startedAt: new Date(startedAt) },
      });
    }
    expect(await generationSpendSince(db, clubId, since)).toBe(600);
    const runs = await listGenerationRuns(db, clubId);
    expect(runs.map((run) => run.costCents)).toEqual([280, 320, 500]);
  });
});
