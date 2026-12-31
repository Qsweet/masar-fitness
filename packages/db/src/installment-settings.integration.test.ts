import { OWNER_INSTALLMENT_SETTINGS } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDb,
  getInstallmentSettings,
  setInstallmentsOpen,
  staffActor,
  updateInstallmentSettings,
  type Db,
} from "./index";
import { createTestClub, TEST_NOW } from "./test-support/commerce-fixtures";
import { failure, testDatabaseUrl, unwrap } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";

let db: Db;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const NEXT = { ...OWNER_INSTALLMENT_SETTINGS, firstPaymentMinor: 35_000, graceDays: 5 };

async function setup() {
  const clubId = await createTestClub(db);
  const actor = staffActor((await createTestStaff(db, clubId, { role: "owner" })).id);
  return { clubId, actor };
}

describe("إعدادات التقسيط", () => {
  it("بلا صف: قيم المالك، والحفظ يكتبها مع تدقيق بما تغيّر وحده", async () => {
    const { clubId, actor } = await setup();
    const before = await getInstallmentSettings(db, clubId);
    expect(before.settings).toEqual(OWNER_INSTALLMENT_SETTINGS);
    const saved = await updateInstallmentSettings(db, {
      clubId,
      lockToken: before.lockToken,
      settings: NEXT,
      actor,
      now: TEST_NOW,
    });
    expect(unwrap(saved)).toEqual({ changed: true });
    expect((await getInstallmentSettings(db, clubId)).settings).toEqual(NEXT);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { clubId, action: "installment_settings_updated" },
    });
    expect(audit.data).toEqual({
      firstPaymentMinorBefore: 29_900,
      firstPaymentMinorAfter: 35_000,
      graceDaysBefore: 3,
      graceDaysAfter: 5,
    });
  });

  it("تعديلان متزامنان على صفحة واحدة: الأول يُحفظ والثاني يُرفض", async () => {
    const { clubId, actor } = await setup();
    const { lockToken } = await getInstallmentSettings(db, clubId);
    const save = (graceDays: number) =>
      updateInstallmentSettings(db, {
        clubId,
        lockToken,
        settings: { ...OWNER_INSTALLMENT_SETTINGS, graceDays },
        actor,
        now: TEST_NOW,
      });
    const results = await Promise.all([save(4), save(6)]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const rejected = results.find((result) => !result.ok);
    expect(rejected && failure(rejected).reason).toBe("installments.stale_edit");
  });

  it("القيم نفسها: لا كتابة ولا تدقيق", async () => {
    const { clubId, actor } = await setup();
    const { lockToken, settings } = await getInstallmentSettings(db, clubId);
    const saved = await updateInstallmentSettings(db, {
      clubId,
      lockToken,
      settings,
      actor,
      now: TEST_NOW,
    });
    expect(unwrap(saved)).toEqual({ changed: false });
    expect(await db.auditLog.count({ where: { clubId } })).toBe(0);
  });

  it("الفتح والإغلاق بسطر تدقيق، والإعادة بلا أثر", async () => {
    const { clubId, actor } = await setup();
    const input = { clubId, actor, now: TEST_NOW };
    expect(unwrap(await setInstallmentsOpen(db, { ...input, open: true })).changed).toBe(true);
    expect(unwrap(await setInstallmentsOpen(db, { ...input, open: true })).changed).toBe(false);
    expect(unwrap(await setInstallmentsOpen(db, { ...input, open: false })).changed).toBe(true);
    expect((await getInstallmentSettings(db, clubId)).enabled).toBe(false);
    const where = { clubId, action: "installments_closed" };
    expect(await db.auditLog.count({ where })).toBe(1);
  });
});
