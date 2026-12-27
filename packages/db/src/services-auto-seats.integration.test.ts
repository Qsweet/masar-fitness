import { describe, expect, it } from "vitest";
import {
  cancelServiceBooking,
  listBookableSlots,
  replaceSlotCoach,
  setCoachWeeklyHours,
  syncAutoSlots,
} from "./index";
import {
  FRIDAY,
  MORNING,
  NOW,
  book,
  bookWith,
  buy,
  clients,
  clubId,
  coachId,
  db,
  hoursOf,
  newCoach,
  riyadh,
  setting,
  slotAt,
  staff,
  sync,
  useAutoSlotsClub,
} from "./test-support/auto-slots-kit";
import { failure, unwrap } from "./test-support/commerce-orders";
import { TEST_PUBLISHED_HOURS } from "./test-support/service-fixtures";

/** القرار 189: موعد تلقائي متعدد الأماكن عليه حجز، ثم صار يومه إجازة: يبقى لمن حجزه ولا يقبل غيره. */
useAutoSlotsClub();

const WEDNESDAY = 3;
const SEATS = 3;

/** ساعات الصباح بلا الأربعاء (13 يناير) ولا الجمعة. */
async function takeWednesdayOff() {
  const windows = [0, 1, 2, 4, 6].map((weekday) => ({ weekday, ...MORNING }));
  expect(windows.some(({ weekday }) => weekday === WEDNESDAY || weekday === FRIDAY)).toBe(false);
  unwrap(await setCoachWeeklyHours(db, { ...staff, clubId, coachId, windows }));
}

const row = (id: string) => db.serviceSlot.findUniqueOrThrow({ where: { id } });

async function sharedSlot() {
  await setting(coachId, true, 60, SEATS);
  await sync();
  const slotId = await slotAt("13T09:00");
  return { slotId, ...unwrap(await book(slotId)) };
}

describe("يوم إجازة جديد وعليه حجز", () => {
  it("تُغلق المقاعد الشاغرة، وتعود الطاقة نفسها حين يعود اليوم", async () => {
    const { slotId } = await sharedSlot();
    await takeWednesdayOff();
    expect((await sync()).resized).toBe(1);
    expect(await row(slotId)).toMatchObject({ capacity: 1, bookedCount: 1, fullCapacity: SEATS });
    expect(failure(await book(slotId)).reason).toBe("booking.slot_full");
    const listed = await listBookableSlots(db, {
      clubId,
      category: "personal_training",
      from: riyadh("13T00:00"),
      until: riyadh("14T00:00"),
      facilityHours: TEST_PUBLISHED_HOURS,
    });
    expect(listed).toEqual([]);
    expect(await sync()).toEqual({ created: 0, removed: 0, resized: 0 });
    await hoursOf(coachId, MORNING);
    await sync();
    expect(await row(slotId)).toMatchObject({ capacity: SEATS, fullCapacity: null });
    unwrap(await book(slotId));
  });

  it("وردية تبدأ بعد نصف ساعة: الموعد داخلها فيبقى مفتوحًا، والإعادة بلا أثر", async () => {
    const { slotId } = await sharedSlot();
    await hoursOf(coachId, { startMinute: 510, endMinute: 1050 });
    expect((await sync()).resized).toBe(0);
    expect(await row(slotId)).toMatchObject({ capacity: SEATS, fullCapacity: null });
    unwrap(await book(slotId));
    expect(await sync()).toEqual({ created: 0, removed: 0, resized: 0 });
  });

  it("إلغاء حجز في الموعد المغلق لا يفتح مقعده، وإلغاء آخرها يزيل الموعد", async () => {
    const { slotId, bookingId } = await sharedSlot();
    const second = unwrap(await book(slotId));
    await takeWednesdayOff();
    await sync();
    const drop = async (id: string) =>
      unwrap(await cancelServiceBooking(db, { ...staff, clubId, bookingId: id, reason: "club" }));
    await drop(bookingId);
    expect(await row(slotId)).toMatchObject({ capacity: 1, bookedCount: 1, fullCapacity: SEATS });
    expect(failure(await book(slotId)).reason).toBe("booking.slot_full");
    await drop(second.bookingId);
    // خلا قبل الدورة التالية: لا يُحجز في يوم الإجازة
    expect(failure(await book(slotId)).reason).toBe("booking.slot_full");
    expect((await sync()).removed).toBe(1);
    expect(await row(slotId)).toMatchObject({ status: "cancelled", closedAuto: true });
  });

  it("نقله إلى مدرب يعمل يعيد طاقته، ثم لا يغيّرها النظام", async () => {
    const other = await newCoach("مدرب جيم");
    const { slotId } = await sharedSlot();
    await takeWednesdayOff();
    await sync();
    unwrap(await replaceSlotCoach(db, { ...staff, clubId, slotId, coachId: other }));
    const moved = { coachId: other, auto: false, capacity: SEATS, fullCapacity: null };
    expect(await row(slotId)).toMatchObject(moved);
    await sync(other);
    expect(await row(slotId)).toMatchObject(moved);
  });

  it("إطفاء الإعداد يغلقها أيضًا، ومعه الدورة المجدولة ثم لا عمل لها", async () => {
    const { slotId } = await sharedSlot();
    await setting(coachId, false);
    const run = () => syncAutoSlots(db, { facilityHours: TEST_PUBLISHED_HOURS, now: NOW });
    expect(await run()).toMatchObject({ coaches: 1, resized: 1, failures: [] });
    expect(await row(slotId)).toMatchObject({ capacity: 1, fullCapacity: SEATS });
    expect(await run()).toMatchObject({ coaches: 0, resized: 0 });
  });

  it("حجز ثانٍ مع الإغلاق معًا: إما دخل العدد أو قيل ممتلئ، ولا مقعد بعدهما", async () => {
    const { slotId } = await sharedSlot();
    await takeWednesdayOff();
    const entitlementId = await buy();
    const [booking] = await Promise.all([
      bookWith(entitlementId, slotId, clients[0]),
      sync(coachId, clients[1]),
      sync(coachId, clients[2]),
    ]);
    const booked = booking.ok ? 2 : 1;
    expect(await row(slotId)).toMatchObject({
      capacity: booked,
      bookedCount: booked,
      fullCapacity: SEATS,
    });
    expect(booking.ok ? "" : failure(booking).reason).toBe(booking.ok ? "" : "booking.slot_full");
  });
});
