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

/** يزيل مواعيد المدرب التلقائية التي لم تنتهِ ولا حجز عليها (ومنها الجاري): كلها، أو المتقاطعة مع وقت موعد أدخله موظف. */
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
      endsAt: { gt: now },
      ...(overlapping === undefined
        ? {}
        : { AND: { startsAt: { lt: overlapping.endsAt }, endsAt: { gt: overlapping.startsAt } } }),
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
 * يغلق المقاعد الشاغرة في مواعيد تلقائية محجوزة خرجت من الخطة، ويحفظ طاقتها. الجملة تعيد فحص الصف بعد انتظار
 * قفله، فحجز سبقها يدخل في العدد. يرجع عدد ما تغيّر.
 */
export async function closeBookedAuto(tx: Tx, ids: readonly string[], now: Date): Promise<number> {
  return tx.$executeRaw`
    UPDATE service_slots SET full_capacity = capacity, capacity = booked_count, updated_at = ${now}
    WHERE id = ANY(${[...ids]}::uuid[]) AND auto AND status = 'open' AND booked_count > 0
      AND full_capacity IS NULL`;
}

/** عادت الساعات: تعود الطاقة التي أُغلقت، لا الإعداد الحالي، فمن حجز موعدًا لمشترك واحد لا يُضاف إليه غيره. */
export async function reopenBookedAuto(tx: Tx, ids: readonly string[], now: Date): Promise<number> {
  return tx.$executeRaw`
    UPDATE service_slots SET capacity = full_capacity, full_capacity = NULL, updated_at = ${now}
    WHERE id = ANY(${[...ids]}::uuid[]) AND auto AND status = 'open' AND full_capacity IS NOT NULL`;
}
