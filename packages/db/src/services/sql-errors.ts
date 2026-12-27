/**
 * سدود القاعدة الأخيرة للخدمات (القرار 173) ⇒ سبب خطأ العمل. القرار في المجال يعطي السبب قبل الكتابة؛ هذه
 * تغطي السباق الذي يفوته: مقعد أخير، جلسة أخيرة، موعدان متداخلان.
 */
import { DomainError } from "@masar/domain";
import { constraintName } from "../commerce/sql-errors";

const SERVICE_GUARD_REASONS: ReadonlyMap<string, string> = new Map([
  ["service_entitlements_sessions_within_total", "booking.no_sessions_left"],
  ["service_slots_booked_within_capacity", "booking.slot_full"],
  ["service_bookings_slot_customer_live_key", "booking.already_booked"],
  ["service_booking_entitlement_not_active", "booking.entitlement_not_active"],
  ["service_booking_order_not_settled", "booking.entitlement_not_active"],
  ["service_booking_slot_not_open", "booking.slot_not_open"],
  ["service_booking_after_validity", "booking.after_validity"],
  ["service_booking_category_mismatch", "booking.category_mismatch"],
  ["service_booking_customer_overlap", "booking.customer_overlap"],
  ["service_booking_daily_limit", "booking.daily_limit"],
  ["service_booking_weekly_limit", "booking.weekly_limit"],
  ["service_booking_makeup_only", "booking.makeup_only"],
  ["service_slot_coach_overlap", "slot.coach_overlap"],
  ["service_slot_coach_inactive", "slot.coach_inactive"],
  ["service_coaches_club_crm_user_key", "coach.crm_user_taken"],
  ["service_slot_coach_category", "slot.coach_category_mismatch"],
  // الاسم الذي يرفع به محفّز القاعدة تغيير الخدمة وعليها موعد لم ينتهِ
  ["service_slots_coach_fkey", "coach.category_in_use"],
]);

/** ما عدا هذه undefined فيبقى عطلًا: القيد الذي يرفض كتابة الكود نفسه خلل يجب أن يظهر. */
export function mapServiceDbError(error: unknown): DomainError | undefined {
  const name = constraintName(error);
  const reason = name === undefined ? undefined : SERVICE_GUARD_REASONS.get(name);
  return reason === undefined ? undefined : new DomainError("conflict", reason, { cause: error });
}
