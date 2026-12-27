import { randomUUID } from "node:crypto";
import { createDb, getServicePackage, getServiceSlot, type Db } from "@masar/db";
import {
  buyService,
  createServiceProduct,
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  TEST_OPEN_HOURS,
  testDatabaseUrl,
  testPhone,
  truncateSalesState,
  type PaidService,
} from "@masar/db/test-support";
import { hasPermission, type Permission, type StaffRole } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { COACH, PACKAGE, idIn, run, type Action } from "@/test/services-action-kit";
import { ALL_FROM, ALL_TO } from "../services/time-fields";

/**
 * إجراءات شاشات الخدمات على قاعدة حقيقية (القرار 179): الصلاحية قبل القراءة، والنادي من الجلسة، والعلم،
 * والتدقيق. الحارس مستبدل بفحص الدور نفسه، والساعة مثبتة.
 */
const NOW = new Date("2027-01-10T07:00:00Z");
const HOUR_MS = 3_600_000;
const FORBIDDEN = "forbidden";
const PRICE = 10_000;
const TERMS = {
  category: "swimming",
  package: { kind: "sessions", sessions: 3 },
  validityDays: 30,
  sessionMinutes: 60,
  private: false,
} as const;

let db: Db;
let staff: { id: string; clubId: string; role: StaffRole };
let owner: typeof staff;
let stranger: typeof staff;
const flags = { CHECKOUT_ENABLED: true, SERVICES_ENABLED: true };

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({ getEnv: () => flags }));
vi.mock("@/server/services/sale-gate", () => ({
  publishedFacilityHours: () => Promise.resolve(TEST_OPEN_HOURS),
}));
/** البريد غير مضبوط هنا؛ إرساله في `cancellation-mail.integration.test.ts`. */
vi.mock("next/server", () => ({ after: (task: () => Promise<unknown>) => void task() }));
vi.mock("@/server/admin/guard", () => ({
  requireStaff: (permission: Permission) =>
    hasPermission(staff.role, permission)
      ? Promise.resolve({ staff })
      : Promise.reject(new Error(FORBIDDEN)),
}));

const packages = await import("./services-packages");
const coaches = await import("./services-coaches");
const schedule = await import("./services-schedule");
const bookings = await import("./services-bookings");
const settings = await import("./services-settings");

async function newCoach(): Promise<string> {
  const coachId = idIn((await run(coaches.saveServiceCoachAction, COACH)).to);
  const updatedAt = NOW.toISOString();
  const hours = { [ALL_FROM]: "08:00", [ALL_TO]: "01:00" };
  await run(coaches.saveCoachHoursAction, { coachId, updatedAt, ...hours });
  return coachId;
}

async function newSlot(coachId: string, startsAt = "2027-01-11T16:00"): Promise<string> {
  const values = { coachId, startsAt, minutes: "60", capacity: "2", weeks: "1" };
  const added = await run(schedule.createServiceSlotsAction, values);
  expect(added.to).toContain("created=1");
  const slot = await db.serviceSlot.findFirstOrThrow({ where: { coachId, status: "open" } });
  return slot.id;
}

async function customer(phone = 1): Promise<PaidService> {
  const service = await createServiceProduct(db, owner.clubId, PRICE, TERMS);
  return buyService(db, service, testPhone(phone), NOW);
}

const actions = async (): Promise<string[]> =>
  (await db.auditLog.findMany({ orderBy: { createdAt: "asc" } })).map((row) => row.action);

beforeAll(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const account = async (role: StaffRole) => {
    const clubId = await createTestClub(db);
    return { id: (await createTestStaff(db, clubId, { role })).id, clubId, role };
  };
  owner = await account("owner");
  stranger = await account("owner");
});

beforeEach(async () => {
  await truncateSalesState(db);
  await db.$executeRaw`TRUNCATE service_coaches, service_settings, service_lesson_windows, audit_logs CASCADE`;
  staff = owner;
  flags.SERVICES_ENABLED = true;
  vi.setSystemTime(NOW);
});

afterAll(async () => {
  vi.useRealTimers();
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("المسار كاملًا", () => {
  it("مدرب وساعاته وموعد وحجز وحضور، وكلٌّ في سجل التدقيق باسم الموظف", async () => {
    const { entitlementId } = await customer();
    await db.$executeRaw`TRUNCATE audit_logs`;
    const slotId = await newSlot(await newCoach());
    const booked = await run(bookings.bookForCustomerAction, { slotId, entitlementId });
    expect(booked.to).toBe(`/admin/services/schedule/${slotId}?done=service_booked`);
    const slot = await getServiceSlot(db, owner.clubId, slotId);
    const bookingId = slot?.bookings[0]?.id ?? "";
    const mark = { bookingId, mark: "attended", day: "2027-01-11" };
    const early = await run(bookings.markAttendanceAction, mark);
    expect(early.state).toEqual({ error: "booking.not_started" });
    vi.setSystemTime(new Date("2027-01-11T13:30:00Z"));
    expect((await run(bookings.markAttendanceAction, mark)).to).toBe(
      "/admin/services/bookings?day=2027-01-11&done=service_attendance_saved",
    );
    expect(await actions()).toEqual([
      "service_coach_saved",
      "service_coach_hours_set",
      "service_slot_created",
      "service_booking_created",
      "service_booking_marked",
    ]);
    const actors = await db.auditLog.findMany({ distinct: ["actor"], select: { actor: true } });
    expect(actors).toEqual([{ actor: `staff:${owner.id}` }]);
  });

  it("باقة: تُنشأ مخفية، ثم تُعرض بفعل منفصل، وتعديل المعروضة يمر بالمراجعة", async () => {
    const productId = randomUUID();
    const values = { ...PACKAGE, productId };
    const noPrice = await run(packages.createServicePackageAction, values);
    expect(noPrice.state?.fields).toEqual({ price: "amount.invalid_format" });
    const created = await run(packages.createServicePackageAction, { ...values, price: "123" });
    expect(idIn(created.to)).toBe(productId);
    // رجوع في المتصفح ثم سعر مصحَّح: يُقال إن المحفوظ غيره، ويبقى المكتوب في النموذج
    const again = await run(packages.createServicePackageAction, { ...values, price: "456" });
    expect(again.state).toMatchObject({
      error: "service_offer.already_created",
      values: { price: "456" },
    });
    const product = () =>
      db.product.findUniqueOrThrow({ where: { id: productId }, include: { versions: true } });
    expect(await product()).toMatchObject({ status: "draft", kind: "service" });
    const token = async () =>
      (await getServicePackage(db, owner.clubId, productId, new Date()))?.lockToken ?? "";
    vi.setSystemTime(new Date(NOW.getTime() + HOUR_MS));
    await run(packages.setServicePackageStatusAction, {
      productId,
      lockToken: await token(),
      action: "publish",
    });
    expect((await product()).status).toBe("active");
    vi.setSystemTime(new Date(NOW.getTime() + 2 * HOUR_MS));
    const edit = { ...values, price: "150", lockToken: await token() };
    const review = await run(packages.saveServicePackageAction, edit);
    expect(review.state?.step).toBe("confirm");
    expect((await product()).versions).toHaveLength(1);
    const saved = await run(packages.saveServicePackageAction, { ...edit, intent: "confirm" });
    expect(saved.to).toContain("done=service_package_saved");
    expect((await product()).versions.map((version) => version.priceMinor).sort()).toEqual([
      12_300, 15_000,
    ]);
  });

  it("إلغاء الموعد بالعدد المعروض وحده، وبسببه", async () => {
    const { entitlementId } = await customer();
    const slotId = await newSlot(await newCoach());
    await run(bookings.bookForCustomerAction, { slotId, entitlementId });
    const cancel = (affected: string, reason: string) =>
      run(schedule.cancelServiceSlotAction, { slotId, affected, reason });
    expect((await cancel("1", "")).state).toEqual({ error: "slot.reason_required" });
    expect((await cancel("0", "coach_unavailable")).state).toEqual({
      error: "slot.bookings_changed",
    });
    expect((await cancel("1", "coach_unavailable")).to).toContain("done=service_slot_cancelled");
    expect((await getServiceSlot(db, owner.clubId, slotId))?.bookings[0]?.status).toBe("cancelled");
  });

  it("إغلاق باقة من استُرد ماله: السبب إلزامي، وحجزه القادم يُلغى", async () => {
    const { entitlementId, orderId } = await customer();
    const slotId = await newSlot(await newCoach());
    await run(bookings.bookForCustomerAction, { slotId, entitlementId });
    const noReason = await run(bookings.closeEntitlementAction, { orderId });
    expect(noReason.state).toEqual({ error: "service_entitlement.reason_required" });
    await run(bookings.closeEntitlementAction, { orderId, reason: "refunded" });
    const row = await db.serviceEntitlement.findUniqueOrThrow({ where: { orderId } });
    expect(row).toMatchObject({ status: "closed", closedReason: "refunded" });
    expect((await getServiceSlot(db, owner.clubId, slotId))?.bookedCount).toBe(0);
  });

  it("الترخيص: لا تأكيد بلا خانته، ويُسجَّل باسم المالك ووقته، ويُسحب", async () => {
    const empty = await run(settings.confirmRehabLicenceAction, {});
    expect(empty.state).toEqual({ error: "service_settings.confirm_required" });
    await run(settings.confirmRehabLicenceAction, { statement: "yes" });
    const read = () => db.serviceSettings.findUnique({ where: { clubId: owner.clubId } });
    expect(await read()).toMatchObject({
      rehabLicenceConfirmedBy: owner.id,
      rehabLicenceConfirmedAt: NOW,
    });
    await run(settings.confirmRehabLicenceAction, { withdraw: "yes" });
    expect((await read())?.rehabLicenceConfirmedBy).toBeNull();
  });
});

/** كل إجراء بطلب صالح الشكل، وأدوار لا تملكه. */
const ID = "0190a0d0-0000-7000-8000-00000000000f";
type AnyAction = (previous: never, formData: FormData) => Promise<unknown>;
const GUARDED: readonly (readonly [string, AnyAction, readonly StaffRole[]])[] = [
  ["createServicePackage", packages.createServicePackageAction, ["sales", "editor"]],
  ["saveServicePackage", packages.saveServicePackageAction, ["sales", "editor"]],
  ["setServicePackageStatus", packages.setServicePackageStatusAction, ["sales", "editor"]],
  ["saveServiceCoach", coaches.saveServiceCoachAction, ["sales", "editor"]],
  ["saveCoachHours", coaches.saveCoachHoursAction, ["sales", "editor"]],
  ["saveCoachAutoSlots", coaches.saveCoachAutoSlotsAction, ["sales", "editor"]],
  ["createServiceSlots", schedule.createServiceSlotsAction, ["sales", "editor"]],
  ["replaceSlotCoach", schedule.replaceSlotCoachAction, ["sales", "editor"]],
  ["cancelServiceSlot", schedule.cancelServiceSlotAction, ["sales", "editor"]],
  ["bookForCustomer", bookings.bookForCustomerAction, ["editor"]],
  ["markAttendance", bookings.markAttendanceAction, ["editor"]],
  ["cancelBooking", bookings.cancelBookingAction, ["sales", "editor"]],
  ["closeEntitlement", bookings.closeEntitlementAction, ["sales", "editor"]],
  ["saveLessonWindow", settings.saveLessonWindowAction, ["sales", "editor"]],
  ["confirmRehabLicence", settings.confirmRehabLicenceAction, ["manager", "sales", "editor"]],
];

describe("الرفض", () => {
  it.each(GUARDED)(
    "%s: الدور بلا صلاحية يُرفض، والعلم المغلق 404",
    async (_name, action, roles) => {
      for (const role of roles) {
        staff = { ...owner, role };
        expect((await run(action as Action<unknown>, { slotId: ID })).thrown, role).toBe(FORBIDDEN);
      }
      staff = owner;
      flags.SERVICES_ENABLED = false;
      expect((await run(action as Action<unknown>, { slotId: ID })).thrown).toContain("404");
      expect(await db.auditLog.count()).toBe(0);
    },
  );

  it("نادٍ آخر: لا يرى ولا يغيّر مدربًا ولا موعدًا ولا حجزًا ولا باقة", async () => {
    const { entitlementId, orderId } = await customer();
    const coachId = await newCoach();
    const slotId = await newSlot(coachId);
    await run(bookings.bookForCustomerAction, { slotId, entitlementId });
    const bookingId = (await getServiceSlot(db, owner.clubId, slotId))?.bookings[0]?.id ?? "";
    const before = await db.auditLog.count();
    staff = stranger;
    const updatedAt = NOW.toISOString();
    const hours = { [ALL_FROM]: "08:00", [ALL_TO]: "10:00" };
    const slot = {
      coachId,
      startsAt: "2027-01-12T16:00",
      minutes: "60",
      capacity: "2",
      weeks: "1",
    };
    const field = [
      await run(coaches.saveServiceCoachAction, { ...COACH, coachId, updatedAt }),
      await run(coaches.saveCoachHoursAction, { coachId, updatedAt, ...hours }),
      await run(schedule.createServiceSlotsAction, slot),
    ].map((result) => result.state?.error);
    expect(field).toEqual(["coach.not_found", "coach.not_found", "coach.not_found"]);
    const cancel = { slotId, affected: "1", reason: "schedule_change" };
    const simple = [
      await run(schedule.replaceSlotCoachAction, { slotId, coachId }),
      await run(schedule.cancelServiceSlotAction, cancel),
      await run(bookings.bookForCustomerAction, { slotId, entitlementId }),
      await run(bookings.cancelBookingAction, { bookingId }),
      await run(bookings.markAttendanceAction, { bookingId, mark: "attended" }),
      await run(bookings.closeEntitlementAction, { orderId, reason: "refunded" }),
    ].map((result) => result.state?.error);
    for (const reason of simple) {
      expect(reason).toMatch(/not_found$/);
    }
    expect(await db.auditLog.count()).toBe(before);
    expect((await getServiceSlot(db, owner.clubId, slotId))?.bookedCount).toBe(1);
  });

  it("باقة نادٍ آخر: لا تُعدَّل ولا تُعرض ولا تُؤرشف ولو برمز قفل صحيح", async () => {
    const { productId } = await createServiceProduct(db, owner.clubId, PRICE, TERMS);
    const read = () =>
      db.product.findUnique({ where: { id: productId }, include: { versions: true } });
    const before = await read();
    const lockToken = (await getServicePackage(db, owner.clubId, productId, NOW))?.lockToken ?? "";
    staff = stranger;
    const edit = { ...PACKAGE, productId, price: "1", lockToken, intent: "confirm" };
    expect((await run(packages.saveServicePackageAction, edit)).state?.error).toBe(
      "services.invalid_request",
    );
    for (const action of ["publish", "unpublish", "archive"]) {
      const change = { productId, lockToken, action };
      expect((await run(packages.setServicePackageStatusAction, change)).state).toEqual({
        error: "catalog.product_not_found",
      });
    }
    expect(await read()).toEqual(before);
    expect(await db.auditLog.count({ where: { clubId: stranger.clubId } })).toBe(0);
  });
});
