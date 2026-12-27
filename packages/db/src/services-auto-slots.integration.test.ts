import { describe, expect, it } from "vitest";
import {
  addCoachException,
  getCoachSchedule,
  setServiceLessonWindow,
  syncAutoSlots,
} from "./index";
import {
  EVENING,
  FRIDAY,
  HOUR_MS,
  LATE_MORNING,
  MONTH,
  MORNING,
  NOW,
  audits,
  book,
  clients,
  clubId,
  coachId,
  db,
  hoursOf,
  newCoach,
  open,
  riyadh,
  setting,
  slotAt,
  staff,
  sync,
  syncInput,
  useAutoSlotsClub,
} from "./test-support/auto-slots-kit";
import { unwrap } from "./test-support/commerce-orders";
import { TEST_PUBLISHED_HOURS } from "./test-support/service-fixtures";

/** القرار 189: إنشاء المواعيد التلقائية وتزامنها وحارس القاعدة، على قاعدة حقيقية. */
useAutoSlotsClub();

describe("إنشاء المواعيد", () => {
  it("شهر كامل بلا الجمعة، بمدة الإعداد وأماكنه، وسطر تدقيق واحد، وإعادته بلا أثر", async () => {
    expect(await sync()).toEqual({ created: MONTH, removed: 0, resized: 0 });
    const rows = await open();
    expect(rows).toHaveLength(MONTH);
    expect(rows.every((row) => row.auto && row.capacity === 1)).toBe(true);
    expect(rows[0]?.startsAt).toEqual(riyadh("12T11:00"));
    expect(
      rows.some((row) => new Date(row.startsAt.getTime() + 3 * HOUR_MS).getUTCDay() === FRIDAY),
    ).toBe(false);
    expect(await sync()).toEqual({ created: 0, removed: 0, resized: 0 });
    const lines = await audits("service_auto_slots_set");
    expect(lines.map((line) => line.data)).toEqual([
      { coachId, created: MONTH, removed: 0, resized: 0 },
    ]);
  });

  it("وردية الخميس العابرة تنتهي الواحدة فجر الجمعة، واليوم التالي يفتح يومًا جديدًا", async () => {
    await hoursOf(coachId, EVENING);
    await sync();
    expect(await slotAt("15T00:00")).toBeTruthy();
    const friday = await db.serviceSlot.count({
      where: { coachId, startsAt: { gt: riyadh("15T00:00"), lt: riyadh("16T00:00") } },
    });
    expect(friday).toBe(0);
    expect(await sync(coachId, db, new Date(NOW.getTime() + 24 * HOUR_MS))).toEqual({
      created: 9,
      removed: 0,
      resized: 0,
    });
  });

  it("المدرب المطفأ إعداده لا مواعيد له، والدورة تمر على الكل بالنظام فاعلًا", async () => {
    await setting(await newCoach("مدرب باء"), false);
    const run = await syncAutoSlots(db, { facilityHours: TEST_PUBLISHED_HOURS, now: NOW });
    expect(run).toEqual({ coaches: 1, created: MONTH, removed: 0, resized: 0, failures: [] });
    const [line] = await audits("service_auto_slots_set");
    expect(line?.actor).toBe("system");
    expect(await audits("service_auto_slots_set")).toHaveLength(1);
  });

  it("إغلاق النادي وتغيير ساعات الخدمة يزيلان الخالي في الدورة التالية", async () => {
    await sync();
    const window = { startMinute: 540, endMinute: 1500 };
    const category = "personal_training";
    unwrap(await setServiceLessonWindow(db, { ...staff, clubId, category, window }));
    const area = TEST_PUBLISHED_HOURS.gym;
    const closure = {
      name: { ar: "إغلاق", en: "Closure" },
      from: "2027-01-13",
      to: "2027-01-13",
      closed: true,
      gym: area,
      pool: area,
    };
    const facilityHours = { ...TEST_PUBLISHED_HOURS, specials: [closure] };
    // موعد الثامنة في 25 يومًا، وثمانية مواعيد يوم الإغلاق
    const run = await syncAutoSlots(db, { facilityHours, now: NOW });
    expect(run).toMatchObject({ created: 0, removed: 25 + 8 });
  });

  it("استثناء يوم يزيل مواعيده الخالية، ويبقى المحجوز منها ويظهر للمالك", async () => {
    await sync();
    unwrap(await book(await slotAt("13T09:00")));
    const exception = { date: "2027-01-13", kind: "unavailable", window: null } as const;
    unwrap(await addCoachException(db, { ...staff, clubId, coachId, exception }));
    expect(await sync()).toEqual({ created: 0, removed: 8, resized: 1 });
    const schedule = await getCoachSchedule(db, syncInput());
    expect(schedule.bookedOutside.map((slot) => slot.startsAt)).toEqual([riyadh("13T09:00")]);
    expect(schedule.upcomingAuto).toBe(MONTH - 8);
  });
});

describe("التزامن", () => {
  it("مولّدات معًا: موعد واحد لكل وقت", async () => {
    const results = await Promise.all(clients.map((client) => sync(coachId, client)));
    expect(results.reduce((sum, result) => sum + result.created, 0)).toBe(MONTH);
    expect(await open()).toHaveLength(MONTH);
  });

  it("حجز يسابق الإزالة: إما محجوز باقٍ، أو مُزال والعميل يُبلَّغ", async () => {
    const [racer = db, other = db] = clients;
    for (const day of ["13", "14", "16", "17", "18", "19"]) {
      await hoursOf(coachId, MORNING);
      await sync();
      const slotId = await slotAt(`${day}T08:00`);
      await hoursOf(coachId, LATE_MORNING);
      const [booked] = await Promise.all([book(slotId, racer), sync(coachId, other)]);
      const row = await db.serviceSlot.findUnique({ where: { id: slotId } });
      expect(row?.bookedCount ?? 0).toBe(booked.ok ? 1 : 0);
      if (!booked.ok) {
        expect(row).toBeNull();
        expect(booked.error.reason).toBe("booking.slot_not_found");
      }
    }
    expect(await sync()).toEqual({ created: 0, removed: 0, resized: 0 });
  });
});

describe("حارس القاعدة", () => {
  it("الموعد اليدوي والمحجوز لا يُحذفان، واليدوي لا يصير تلقائيًا", async () => {
    await sync();
    const booked = await slotAt("13T09:00");
    unwrap(await book(booked));
    await expect(
      db.$executeRaw`DELETE FROM service_slots WHERE id = ${booked}::uuid`,
    ).rejects.toThrow(/service_slot_history_immutable/);
    const free = await slotAt("13T10:00");
    await db.$executeRaw`UPDATE service_slots SET auto = false WHERE id = ${free}::uuid`;
    await expect(
      db.$executeRaw`DELETE FROM service_slots WHERE id = ${free}::uuid`,
    ).rejects.toThrow(/service_slot_history_immutable/);
    await expect(
      db.$executeRaw`UPDATE service_slots SET auto = true WHERE id = ${free}::uuid`,
    ).rejects.toThrow(/service_slot_manual_immutable/);
  });
});
