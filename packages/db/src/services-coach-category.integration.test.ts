import { describe, expect, it } from "vitest";
import {
  cancelServiceSlot,
  createServiceSlot,
  listHoldingSlots,
  replaceSlotCoach,
  saveServiceCoach,
  type Db,
} from "./index";
import type { Tx } from "./commerce/transaction";
import { mapServiceDbError } from "./services/sql-errors";
import {
  HOUR_MS,
  MONTH,
  NOW,
  book,
  bookWith,
  buy,
  clients,
  clubId,
  coachId,
  db,
  newCoach,
  open,
  riyadh,
  slotAt,
  staff,
  sync,
  useAutoSlotsClub,
} from "./test-support/auto-slots-kit";
import { failure, refusalReasons, unwrap } from "./test-support/commerce-orders";
import { TEST_PUBLISHED_HOURS } from "./test-support/service-fixtures";

/** القرار 189: خدمة المدرب تتغير من اللوحة ما دام لا موعد مفتوحًا له لم ينتهِ، والتاريخ يحفظ خدمته. */
useAutoSlotsClub();

interface Over {
  category?: "swimming";
  active?: boolean;
  now?: Date;
}
const save = (over: Over, client: Db | Tx = db) =>
  saveServiceCoach(client, {
    ...staff,
    clubId,
    coachId,
    name: { ar: "مدرب ألف", en: "Coach A" },
    category: "personal_training",
    active: true,
    ...over,
  });
const swim = (client?: Db | Tx, now = NOW) => save({ category: "swimming", now }, client);
const cancel = async (slotId: string) =>
  unwrap(await cancelServiceSlot(db, { ...staff, clubId, slotId, reason: "schedule_change" }));
const manual = (from: string, to: string, client: Db = db) =>
  createServiceSlot(client, {
    ...staff,
    clubId,
    coachId,
    startsAt: riyadh(from),
    endsAt: riyadh(to),
    capacity: 1,
    facilityHours: TEST_PUBLISHED_HOURS,
  });
const categoryNow = async () =>
  (await db.serviceCoach.findUniqueOrThrow({ where: { id: coachId } })).category;
/** لا موعد مفتوح لم ينتهِ بخدمة غير خدمة مدربه. */
const mismatched = () => db.$queryRaw<{ id: string }[]>`
  SELECT s.id::text AS id FROM service_slots s JOIN service_coaches c ON c.id = s.coach_id
  WHERE s.status = 'open' AND s.ends_at > ${NOW} AND s.category <> c.category`;
/** سبب ما رفضته القاعدة نفسها، بلا فحص التطبيق. */
const refusedBy = async (write: Promise<unknown>) =>
  mapServiceDbError(
    await write.then(
      () => undefined,
      (error: unknown) => error,
    ),
  )?.reason;

describe("تغيير خدمة المدرب", () => {
  it("تتغير بعد أن انتهت مواعيده المحجوزة، ويبقى الموعد والحجز بخدمتهما", async () => {
    await sync();
    const slotId = await slotAt("12T11:00");
    const { bookingId } = unwrap(await book(slotId));
    const after = new Date(riyadh("12T12:00").getTime());
    unwrap(await swim(db, after));
    const slot = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(slot).toMatchObject({ category: "personal_training", status: "open", bookedCount: 1 });
    const booking = await db.serviceBooking.findUniqueOrThrow({ where: { id: bookingId } });
    expect(booking.category).toBe("personal_training");
    await sync(coachId, db, after);
    expect(await db.serviceSlot.count({ where: { coachId, category: "swimming" } })).toBe(26 * 4);
    expect(await db.serviceSlot.count({ where: { coachId, category: "personal_training" } })).toBe(
      1,
    );
  });

  it("موعد تلقائي جارٍ بلا حجز لا يمنع، والملغى يبقى بخدمته ولا يعود", async () => {
    await sync(coachId, db, new Date(NOW.getTime() - HOUR_MS));
    const slotId = await slotAt("13T15:00");
    await cancel(slotId);
    unwrap(await swim(db, new Date(NOW.getTime() + HOUR_MS / 2)));
    await sync();
    const cancelled = await db.serviceSlot.findUniqueOrThrow({ where: { id: slotId } });
    expect(cancelled).toMatchObject({ status: "cancelled", category: "personal_training" });
    const rows = await open();
    expect(rows.map((row) => row.startsAt)).not.toContainEqual(riyadh("13T15:00"));
    // نافذة السباحة تبدأ الواحدة: أربعة مواعيد حتى الخامسة، ناقص الملغى
    expect(rows).toHaveLength(26 * 4 - 1);
  });

  it("المحجوز واليدوي القادمان يمنعان ويُسمَّيان ولا يُحذف شيء، وبعد حسمهما تتغير", async () => {
    const other = await newCoach("مدرب جيم");
    await sync();
    const booked = await slotAt("13T09:00");
    unwrap(await book(booked));
    const { slotId } = unwrap(await manual("14T09:00", "14T10:00"));
    expect(failure(await swim()).reason).toBe("coach.category_in_use");
    expect(await open()).toHaveLength(MONTH);
    const holding = await listHoldingSlots(db, { clubId, coachId, now: NOW });
    expect(holding.map(({ id, bookedCount }) => [id, bookedCount])).toEqual([
      [booked, 1],
      [slotId, 0],
    ]);
    unwrap(await replaceSlotCoach(db, { ...staff, clubId, slotId: booked, coachId: other }));
    expect(failure(await swim()).reason).toBe("coach.category_in_use");
    await cancel(slotId);
    unwrap(await swim());
    expect(await categoryNow()).toBe("swimming");
  });

  it("الإيقاف يزيل الخالي، ويُرفض كله ما دام حجز قائم", async () => {
    await sync();
    const slotId = await slotAt("13T09:00");
    unwrap(await book(slotId));
    expect(failure(await save({ active: false })).reason).toBe("coach.has_open_slots");
    expect(await open()).toHaveLength(MONTH);
    await cancel(slotId);
    unwrap(await save({ active: false }));
    expect(await open()).toHaveLength(0);
  });
});

describe("سدّ القاعدة، لنسخة أقدم من الموقع أو لكتابة مباشرة", () => {
  const change = () =>
    db.serviceCoach.update({
      where: { id: coachId },
      data: { category: "swimming", updatedAt: NOW },
    });

  it("موعد مفتوح لم ينتهِ يمنع تغيير الخدمة بالاسم الذي تعرفه النسخة الأقدم", async () => {
    await sync();
    expect(await refusedBy(change())).toBe("coach.category_in_use");
    expect(await categoryNow()).toBe("personal_training");
    await db.$executeRaw`DELETE FROM service_slots`;
    await change();
    expect(await categoryNow()).toBe("swimming");
  });

  it("موعد بخدمة غير خدمة مدربه يُرفض عند الإنشاء وعند النقل", async () => {
    const times = { startsAt: riyadh("13T09:00"), endsAt: riyadh("13T10:00") };
    const row = { clubId, coachId, capacity: 1, ...times, createdAt: NOW, updatedAt: NOW };
    const wrong = db.serviceSlot.create({ data: { ...row, category: "swimming" } });
    expect(await refusedBy(wrong)).toBe("slot.coach_category_mismatch");
    const slot = await db.serviceSlot.create({ data: { ...row, category: "personal_training" } });
    const swimmer = await newCoach("مدرب جيم");
    await db.serviceCoach.update({ where: { id: swimmer }, data: { category: "swimming" } });
    const move = db.serviceSlot.update({ where: { id: slot.id }, data: { coachId: swimmer } });
    expect(await refusedBy(move)).toBe("slot.coach_category_mismatch");
  });
});

describe("تغيير الخدمة مع كتابات أخرى في اللحظة نفسها", () => {
  const ROUNDS = 6;
  const LOCK_WAIT_MS = 250;

  it("مع حجز: إما يبقى الحجز والخدمة، أو تتغير الخدمة ولا حجز", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await db.$executeRaw`TRUNCATE service_bookings, service_slots CASCADE`;
      await db.serviceCoach.update({
        where: { id: coachId },
        data: { category: "personal_training", updatedAt: NOW },
      });
      await sync();
      const slotId = await slotAt("13T14:00");
      const entitlementId = await buy();
      const [booking, moved] = await Promise.all([
        bookWith(entitlementId, slotId, clients[0]),
        swim(clients[1]),
      ]);
      expect(booking.ok).toBe(!moved.ok);
      expect(moved.ok ? [] : refusalReasons([moved])).toEqual(
        moved.ok ? [] : ["coach.category_in_use"],
      );
      expect(await mismatched()).toEqual([]);
    }
  });

  /** يمسك معاملة مفتوحة بعد `first`، ويبدأ `second` وهي تنتظر قفلها، ثم يعتمدها. */
  async function overlap<T>(first: (tx: Tx) => Promise<unknown>, second: () => Promise<T>) {
    let waiting: Promise<T> | undefined;
    await db.$transaction(async (tx) => {
      await first(tx);
      waiting = second();
      await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
    });
    return waiting ?? expect.fail("لم يبدأ الثاني");
  }

  it("حجز اعتُمد والتغيير ينتظر قفل الموعد: يُرفض التغيير كله", async () => {
    await sync();
    const slotId = await slotAt("13T14:00");
    const entitlementId = await buy();
    const { customerId } = await db.serviceEntitlement.findUniqueOrThrow({
      where: { id: entitlementId },
    });
    const ids = { clubId, entitlementId, slotId, customerId };
    const data = { ...ids, category: "personal_training", createdAt: NOW, updatedAt: NOW };
    const moved = await overlap(
      (tx) => tx.serviceBooking.create({ data }),
      () => swim(clients[1]),
    );
    expect(failure(moved).reason).toBe("coach.category_in_use");
    expect(await open()).toHaveLength(MONTH);
  });

  it("تغيير اعتُمد والحجز والمولّد ينتظران: لا حجز، والمواعيد بالخدمة الجديدة", async () => {
    await sync();
    const slotId = await slotAt("13T14:00");
    const entitlementId = await buy();
    const [booking] = await overlap(
      async (tx) => unwrap(await swim(tx)),
      () => Promise.all([bookWith(entitlementId, slotId, clients[1]), sync(coachId, clients[2])]),
    );
    expect(booking.ok).toBe(false);
    await sync();
    expect(await mismatched()).toEqual([]);
    expect(await open()).toHaveLength(26 * 4);
  });

  it("مع المولّد ومع موعد يدوي: لا يبقى موعد بخدمة غير خدمة مدربه", async () => {
    await Promise.all([
      sync(coachId, clients[0]),
      swim(clients[1]),
      sync(coachId, clients[2]),
      manual("13T14:00", "13T15:00", clients[3]),
    ]);
    expect(await mismatched()).toEqual([]);
    await sync();
    expect(await mismatched()).toEqual([]);
    const starts = (await open()).map((row) => row.startsAt.getTime());
    expect(new Set(starts).size).toBe(starts.length);
  });
});
