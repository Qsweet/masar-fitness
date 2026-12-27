import type * as MasarDb from "@masar/db";
import {
  createDb,
  createServiceSlot,
  type loadClubHours,
  setServiceLessonWindow,
  staffActor,
  type Db,
} from "@masar/db";
import {
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { serviceSlotPath } from "@/config/admin-services";
import { COACH, idIn, run } from "@/test/services-action-kit";
import { ALL_FROM, ALL_TO } from "../services/time-fields";

/**
 * المواعيد التلقائية من اللوحة والعامل المجدول (القرار 189): حفظ الإعداد أو الساعات أو الخدمة يحدّث المواعيد فورًا،
 * والعامل يكملها. الأحد 10 يناير 2027، العاشرة صباحًا في الرياض.
 */
const NOW = new Date("2027-01-10T07:00:00Z");
let db: Db;
let staff: { id: string; clubId: string; role: "owner" };
const flags = { CHECKOUT_ENABLED: true, SERVICES_ENABLED: true };
const logged = vi.fn();

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({ getEnv: () => flags }));
vi.mock("@/server/logger", () => ({ logger: { error: logged, info: vi.fn(), warn: vi.fn() } }));
const clubHours = vi.hoisted(() => vi.fn<typeof loadClubHours>());
vi.mock("@masar/db", async (original) => {
  const actual = await original<typeof MasarDb>();
  clubHours.mockImplementation(actual.loadClubHours);
  return { ...actual, loadClubHours: clubHours };
});
vi.mock("next/server", () => ({ after: (task: () => Promise<unknown>) => void task() }));
vi.mock("@/server/admin/guard", () => ({ requireStaff: () => Promise.resolve({ staff }) }));

const coaches = await import("./services-coaches");
const { runAutoSchedule } = await import("@/server/services/auto-schedule");

const updatedAt = NOW.toISOString();
const AUTO = { enabled: "yes", minutes: "٦٠", capacity: "1" };
const setHours = (coachId: string, from: string, to: string) =>
  run(coaches.saveCoachHoursAction, { coachId, updatedAt, [ALL_FROM]: from, [ALL_TO]: to });
const setAuto = (coachId: string, over: Record<string, string> = {}) =>
  run(coaches.saveCoachAutoSlotsAction, { coachId, updatedAt, ...AUTO, ...over });
const upcoming = (coachId: string) =>
  db.serviceSlot.count({ where: { coachId, status: "open", auto: true } });

async function newCoach(): Promise<string> {
  const coachId = idIn((await run(coaches.saveServiceCoachAction, COACH)).to);
  await setHours(coachId, "14:00", "17:00");
  return coachId;
}

beforeAll(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const clubId = await createTestClub(db);
  staff = { id: (await createTestStaff(db, clubId, { role: "owner" })).id, clubId, role: "owner" };
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE service_coaches, service_lesson_windows, audit_logs CASCADE`;
  flags.SERVICES_ENABLED = true;
  logged.mockClear();
});

afterAll(async () => {
  vi.useRealTimers();
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("حفظ المدرب يحدّث مواعيده", () => {
  it("مطفأ حتى يُشغَّل، ثم شهر كامل، ثم يتبع الساعات والإطفاء", async () => {
    const coachId = await newCoach();
    expect(await upcoming(coachId)).toBe(0);
    expect((await setAuto(coachId)).to).toBe(
      `/admin/services/coaches/${coachId}?done=service_auto_slots_saved`,
    );
    expect(await upcoming(coachId)).toBe(86);
    await setHours(coachId, "14:00", "18:00");
    expect(await upcoming(coachId)).toBe(116);
    const actor = staffActor(staff.id);
    const actors = await db.auditLog.findMany({ distinct: ["actor"], select: { actor: true } });
    expect(actors).toEqual([{ actor }]);
    await setAuto(coachId, { enabled: "" });
    expect(await upcoming(coachId)).toBe(0);
  });

  it("تغيير الخدمة من اللوحة ينجح ومواعيده تلقائية خالية، والمواعيد بالخدمة الجديدة", async () => {
    const coachId = await newCoach();
    await setAuto(coachId);
    const moved = { ...COACH, coachId, updatedAt, category: "personal_training" };
    expect((await run(coaches.saveServiceCoachAction, moved)).to).toContain("done=");
    expect(await db.serviceSlot.count({ where: { coachId, category: "swimming" } })).toBe(0);
    // ساعات صالة الجمعة تشمل الثانية، فالشهر كامل
    expect(await upcoming(coachId)).toBe(90);
  });

  it("مدة أو أماكن غير صالحة تُرفض على حقلها", async () => {
    const coachId = await newCoach();
    const minutes = await setAuto(coachId, { minutes: "ساعة" });
    expect(minutes.state?.fields).toEqual({ minutes: "slot.minutes_invalid" });
    const capacity = await setAuto(coachId, { capacity: "40" });
    expect(capacity.state?.fields).toEqual({ capacity: "slot.capacity_invalid" });
    expect(await upcoming(coachId)).toBe(0);
  });

  it("تعثّر المواعيد لا يُسقط الحفظ: يُسجَّل، والعامل المجدول يكملها", async () => {
    const coachId = await newCoach();
    clubHours.mockRejectedValueOnce(new Error("hours unavailable"));
    expect((await setAuto(coachId)).to).toContain("done=service_slots_delayed");
    expect(logged).toHaveBeenCalledOnce();
    expect(await upcoming(coachId)).toBe(0);
    // العامل يقرأ ساعات النادي بنفسه: المسبح يفتح الثالثة يوم الجمعة، فموعد الثانية لا يُفتح في أربع جُمع
    expect(await runAutoSchedule()).toEqual({
      enabled: true,
      coaches: 1,
      created: 86,
      removed: 0,
      resized: 0,
      failed: 0,
    });
    expect(await runAutoSchedule()).toMatchObject({ created: 0, removed: 0 });
  });
});

describe("ساعات النادي المنشورة لا تُقرأ", () => {
  it("يُحفظ ولا تتغير المواعيد، ويُقال ذلك بعد كل حفظ", async () => {
    const coachId = await newCoach();
    await setAuto(coachId);
    const before = await upcoming(coachId);
    clubHours.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    const saves = [
      await setHours(coachId, "14:00", "18:00"),
      await setAuto(coachId, { enabled: "" }),
      await run(coaches.saveServiceCoachAction, { ...COACH, coachId, updatedAt }),
    ];
    const path = `/admin/services/coaches/${coachId}?done=service_slots_hours_unreadable`;
    expect(saves.map((save) => save.to)).toEqual([path, path, path]);
    expect(await upcoming(coachId)).toBe(before);
    const saved = await db.serviceCoach.findUniqueOrThrow({ where: { id: coachId } });
    expect(saved.autoSlots).toBe(false);
  });
});

describe("ما يمنع تغيير الخدمة", () => {
  it("الرفض يسمّي المواعيد بعددها وروابطها، ويبقى ما كُتب", async () => {
    const coachId = await newCoach();
    const startsAt = new Date("2027-01-11T14:00:00+03:00");
    const manual = await createServiceSlot(db, {
      clubId: staff.clubId,
      coachId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 3_600_000),
      capacity: 1,
      facilityHours: (await clubHours(db)) ?? expect.fail("لا ساعات"),
      actor: staffActor(staff.id),
      now: NOW,
    });
    const slotId = manual.ok ? manual.value.slotId : "";
    const edit = { ...COACH, coachId, updatedAt };
    for (const [over, error] of [
      [{ category: "personal_training" }, "coach.category_in_use"],
      [{ active: "" }, "coach.has_open_slots"],
    ] as const) {
      const { state } = await run(coaches.saveServiceCoachAction, { ...edit, ...over });
      expect(state).toMatchObject({ error, detail: "1", values: over });
      expect(state?.links).toEqual([
        {
          href: serviceSlotPath(slotId),
          label: expect.stringContaining("أُضيف باليد") as string,
        },
      ]);
    }
  });
});

describe("العامل المجدول", () => {
  it("الخدمات مغلقة: لا قراءة ولا كتابة", async () => {
    const coachId = await newCoach();
    await setAuto(coachId);
    await db.$executeRaw`TRUNCATE service_slots CASCADE`;
    flags.SERVICES_ENABLED = false;
    expect(await runAutoSchedule()).toMatchObject({ enabled: false, coaches: 0 });
    expect(await upcoming(coachId)).toBe(0);
  });

  it("يتبع ساعات الخدمة حين تضيق", async () => {
    const coachId = await newCoach();
    await setAuto(coachId);
    const window = { startMinute: 900, endMinute: 1320 };
    const actor = staffActor(staff.id);
    const input = { clubId: staff.clubId, category: "swimming", window, actor, now: NOW } as const;
    expect((await setServiceLessonWindow(db, input)).ok).toBe(true);
    // ساعات المسبح الافتراضية: الجمعة من الثالثة؛ فموعد الثانية زال من بقية الأيام
    expect(await runAutoSchedule()).toMatchObject({ created: 0, removed: 26, failed: 0 });
  });
});
