/**
 * إزالة المواعيد التلقائية وحفظ ما لا يُعاد (القرار 189). كل دالة هنا داخل معاملة تمسك قفل المدرب، وتأخذ أقفال
 * المواعيد بعده: لا مسار حجز يأخذ قفل المدرب، فلا تعانق. القفل يسبق القرار: حجز وصل قبله يُخرج موعده من الإزالة،
 * وحجز بعده لا يجد الموعد فيرى العميل أنه لم يعد متاحًا.
 */
import type { SlotTimes } from "@masar/domain";
import type { Tx } from "../commerce/transaction";

/**
 * يزيل من هذه المواعيد ما هو تلقائي مفتوح بلا حجز. ما لم يُحجز يومًا يُحذف، وما أُلغي حجزه سابقًا يُغلق فيبقى
 * تاريخه. لا رسالة لأحد: لا حجز قائم فيها. يرجع عدد ما أُزيل.
 */
export async function removeUnbookedAuto(
  tx: Tx,
  ids: readonly string[],
  now: Date,
): Promise<number> {
  if (ids.length === 0) {
    return 0;
  }
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM service_slots
    WHERE id = ANY(${[...ids]}::uuid[]) AND auto AND status = 'open' AND booked_count = 0
    ORDER BY id FOR UPDATE`;
  const removable = locked.map((row) => row.id);
  await tx.$executeRaw`
    UPDATE service_slots s SET status = 'cancelled', closed_auto = true, cancelled_at = ${now},
      updated_at = ${now}
    WHERE s.id = ANY(${removable}::uuid[])
      AND EXISTS (SELECT 1 FROM service_bookings b WHERE b.slot_id = s.id)`;
  await tx.$executeRaw`
    DELETE FROM service_slots WHERE id = ANY(${removable}::uuid[]) AND status = 'open'`;
  return removable.length;
}

/** يزيل مواعيد المدرب التلقائية القادمة التي لا حجز عليها: كلها، أو المتقاطعة مع وقت موعد أدخله موظف. */
export async function clearUpcomingAuto(
  tx: Tx,
  coachId: string,
  now: Date,
  overlapping?: SlotTimes,
): Promise<number> {
  const rows = await tx.serviceSlot.findMany({
    where: {
      coachId,
      auto: true,
      status: "open",
      bookedCount: 0,
      startsAt: { gt: now, ...(overlapping === undefined ? {} : { lt: overlapping.endsAt }) },
      ...(overlapping === undefined ? {} : { endsAt: { gt: overlapping.startsAt } }),
    },
    select: { id: true },
  });
  return removeUnbookedAuto(
    tx,
    rows.map((row) => row.id),
    now,
  );
}

/** لا يُعاد موعد تلقائي لهذا المدرب في هذا الوقت. */
export async function skipAutoSlot(tx: Tx, coachId: string, slot: SlotTimes): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO service_slot_skips (coach_id, starts_at, ends_at)
    VALUES (${coachId}::uuid, ${slot.startsAt}, ${slot.endsAt}) ON CONFLICT DO NOTHING`;
}

/**
 * قبل تغيير خدمة المدرب: الموعد يحمل خدمة مدربه بمفتاح مركّب، فكل تلقائي لم يُحجز يومًا يُحذف، ومنه ما مضى. ما
 * ألغاه موظف من القادم يبقى وقته في `service_slot_skips` فلا يعود. ما حُجز يومًا يبقى، ومفتاحه يرفض التغيير.
 */
export async function dropNeverBookedAuto(tx: Tx, coachId: string, now: Date): Promise<number> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM service_slots
    WHERE coach_id = ${coachId}::uuid AND auto AND booked_count = 0 ORDER BY id FOR UPDATE`;
  const ids = locked.map((row) => row.id);
  await tx.$executeRaw`
    INSERT INTO service_slot_skips (coach_id, starts_at, ends_at)
    SELECT coach_id, starts_at, ends_at FROM service_slots
    WHERE id = ANY(${ids}::uuid[]) AND status = 'cancelled' AND NOT closed_auto AND ends_at > ${now}
    ON CONFLICT DO NOTHING`;
  return tx.$executeRaw`
    DELETE FROM service_slots s WHERE s.id = ANY(${ids}::uuid[])
      AND NOT EXISTS (SELECT 1 FROM service_bookings b WHERE b.slot_id = s.id)`;
}
