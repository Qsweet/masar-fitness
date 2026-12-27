import { describe, expect, it } from "vitest";
import {
  cancelServiceBooking,
  cancelServiceSlot,
  createServiceSlot,
  getCoachSchedule,
  replaceSlotCoach,
  setCoachAutoSlots,
  syncAutoSlots,
} from "./index";
import {
  EVENING,
  LATE_MORNING,
  MONTH,
  MORNING,
  NOW,
  book,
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
import { failure, refusalReasons, unwrap } from "./test-support/commerce-orders";
import { TEST_PUBLISHED_HOURS } from "./test-support/service-fixtures";

/** القرار 189: ما يغيّره الموظف والمالك (إلغاء ونقل وساعات وإعداد وخدمة وإيقاف) وأثره على المواعيد التلقائية. */
useAutoSlotsClub();

describe("ما يقرره الموظف يبقى", () => {
  it("الموعد الملغى لا يعود، ولا بعد تغيير الساعات والعودة إليها", async () => {
    await sync();
    const slotId = await slotAt("13T09:00");
    unwrap(await cancelServiceSlot(db, { ...staff, clubId, slotId, reason: "schedule_change" }));
    expect(await sync()).toEqual({ created: 0, removed: 0, resized: 0 });
    await hoursOf(coachId, EVENING);
    await sync();
    await hoursOf(coachId, MORNING);
    await sync();
    const back = await db.serviceSlot.count({
      where: { coachId, startsAt: riyadh("13T09:00"), status: "open" },
    });
    expect(back).toBe(0);
    expect(await open()).toHaveLength(MONTH - 1);
  });

  it("الموعد اليدوي يغلب التلقائي الخالي ولا يُمس، ويُرفض فوق المحجوز", async () => {
    await sync();
    unwrap(await book(await slotAt("13T12:00")));
    const manual = (from: string, to: string) =>
      createServiceSlot(db, {
        ...staff,
        clubId,
        coachId,
        startsAt: riyadh(from),
        endsAt: riyadh(to),
        capacity: 3,
        facilityHours: TEST_PUBLISHED_HOURS,
      });
    const { slotId } = unwrap(await manual("13T08:30", "13T10:00"));
    expect(failure(await manual("13T12:30", "13T13:30")).reason).toBe("slot.coach_overlap");
    expect(await sync()).toEqual({ created: 0, removed: 0, resized: 0 });
    await hoursOf(coachId, EVENING);
    await sync();
    const row = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(row).toMatchObject({ status: "open", auto: false, capacity: 3 });
  });

  it("تبديل المدرب ينقل الموعد يدويًا، ولا يعيده لصاحبه الأول", async () => {
    const other = await newCoach("مدرب جيم");
    await sync();
    await sync(other);
    const slotId = await slotAt("13T09:00");
    unwrap(await book(slotId));
    unwrap(await replaceSlotCoach(db, { ...staff, clubId, slotId, coachId: other }));
    expect(await sync()).toEqual({ created: 0, removed: 0, resized: 0 });
    expect(await sync(other)).toEqual({ created: 0, removed: 0, resized: 0 });
    const row = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(row).toMatchObject({ coachId: other, auto: false, bookedCount: 1 });
    expect(await open()).toHaveLength(MONTH - 1);
  });
});

describe("تغيير الساعات والإعداد", () => {
  it("الخالي يتبع الساعات الجديدة، والمحجوز يبقى ويُعدّ للمالك، ولا رسالة لأحد", async () => {
    await sync();
    const kept = await slotAt("13T08:00");
    unwrap(await book(kept));
    unwrap(await book(await slotAt("13T12:00")));
    await hoursOf(coachId, LATE_MORNING);
    // 8 و9 من 25 يومًا إلا المحجوز، ومقابلها 5 و6 مساءً من 26 يومًا
    expect(await sync()).toEqual({ created: 52, removed: 49, resized: 1 });
    const schedule = await getCoachSchedule(db, syncInput());
    expect(schedule.bookedOutside.map((slot) => slot.id)).toEqual([kept]);
    const mails = await db.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM service_cancellation_emails`;
    expect(mails[0]?.n).toBe(0);
  });

  it("موعد أُلغي حجزه سابقًا يُغلق بتاريخه، ويُفتح من جديد إن عادت الساعات", async () => {
    await sync();
    const slotId = await slotAt("13T08:00");
    const { bookingId } = unwrap(await book(slotId));
    unwrap(await cancelServiceBooking(db, { ...staff, clubId, bookingId, reason: "club" }));
    await hoursOf(coachId, LATE_MORNING);
    await sync();
    const closed = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(closed).toMatchObject({ status: "cancelled", closedAuto: true });
    await hoursOf(coachId, MORNING);
    await sync();
    expect(await slotAt("13T08:00")).not.toBe(slotId);
  });

  it("المدة والأماكن تتبدل على الخالي، وإطفاء الإعداد يزيله ويبقي المحجوز", async () => {
    await sync();
    unwrap(await book(await slotAt("13T09:00")));
    await setting(coachId, true, 90, 2);
    await sync();
    const rows = (await open()).filter((row) => row.bookedCount === 0);
    expect(rows.every((row) => row.capacity === 2)).toBe(true);
    expect(new Set(rows.map((row) => row.endsAt.getTime() - row.startsAt.getTime()))).toEqual(
      new Set([90 * 60_000]),
    );
    await setting(coachId, false);
    const run = await syncAutoSlots(db, { facilityHours: TEST_PUBLISHED_HOURS, now: NOW });
    expect(run.removed).toBe(rows.length);
    expect(await open()).toHaveLength(1);
  });

  it("إعداد خاطئ أو نموذج قديم يُرفض", async () => {
    const input = { ...staff, clubId, coachId };
    const bad = { enabled: true, minutes: 0, capacity: 1 };
    const good = { ...bad, minutes: 60 };
    const stale = { ...input, setting: good, expectedUpdatedAt: new Date(0) };
    expect(
      refusalReasons([
        await setCoachAutoSlots(db, { ...input, setting: bad }),
        await setCoachAutoSlots(db, stale),
      ]),
    ).toEqual(["slot.minutes_invalid", "coach.stale_edit"]);
  });
});
