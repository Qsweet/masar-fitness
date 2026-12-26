/**
 * حق الشراء لخدمة (القرار 173): يُنشأ مع الطلب معلّقًا، ويُفعَّل مرة واحدة عند الدفع المتحقق منه، وصلاحيته
 * من وقت الدفع. الحالة المعروضة تُشتق عند القراءة: الحق الساري الذي بلغ نهايته منتهٍ وإن لم يُكتب.
 */
import type { ServiceCategory, ServicePackage } from "./offer";

const MS_PER_DAY = 86_400_000;

export const ENTITLEMENT_STATUSES = ["pending", "active", "closed"] as const;
export type EntitlementStatus = (typeof ENTITLEMENT_STATUSES)[number];

export function isEntitlementStatus(value: unknown): value is EntitlementStatus {
  return ENTITLEMENT_STATUSES.some((status) => status === value);
}

/** أسباب الإغلاق: قائمة مغلقة تُكتب رمزًا. */
export const ENTITLEMENT_CLOSE_REASONS = [
  "order_expired",
  "order_cancelled",
  "refunded",
  "payment_reversed",
  "staff_closed",
] as const;
export type EntitlementCloseReason = (typeof ENTITLEMENT_CLOSE_REASONS)[number];

/** الأسباب التي يختارها الموظف؛ الباقي يكتبه النظام مع إنهاء الطلب أو إلغائه. */
export const STAFF_CLOSE_REASONS = ["refunded", "payment_reversed", "staff_closed"] as const;
export type StaffCloseReason = (typeof STAFF_CLOSE_REASONS)[number];

export function isStaffCloseReason(value: unknown): value is StaffCloseReason {
  return STAFF_CLOSE_REASONS.some((reason) => reason === value);
}

/** نهاية الصلاحية (حدّ غير مشمول): وقت الدفع + أيام الباقة × 24 ساعة. الصيغة نفسها في محفّز القاعدة. */
export function serviceValidUntil(paidAt: Date, validityDays: number): Date {
  return new Date(paidAt.getTime() + validityDays * MS_PER_DAY);
}

export interface EntitlementRecord {
  readonly status: EntitlementStatus;
  readonly category: ServiceCategory;
  readonly package: ServicePackage;
  readonly validUntil: Date | null;
  /** الحجوزات غير الملغاة: المحجوز القادم مع ما حُضر أو فات. */
  readonly sessionsBooked: number;
  /** ما حُضر أو سُجّل غيابًا. */
  readonly sessionsUsed: number;
}

export type EntitlementState = EntitlementStatus | "expired";

export interface EntitlementStanding {
  readonly state: EntitlementState;
  /** null لباقة المدة: لا عدد جلسات لها. */
  readonly sessionsTotal: number | null;
  readonly sessionsUsed: number;
  /** محجوز لم يُحسم بعد. */
  readonly sessionsReserved: number;
  readonly sessionsRemaining: number | null;
  readonly validUntil: Date | null;
}

export function entitlementState(
  record: Pick<EntitlementRecord, "status" | "validUntil">,
  now: Date,
): EntitlementState {
  const { status, validUntil } = record;
  if (status === "active" && validUntil !== null && now.getTime() >= validUntil.getTime()) {
    return "expired";
  }
  return status;
}

/** ما يُعرض للعميل والموظف: المستهلك والمحجوز والمتبقي وتاريخ النهاية. */
export function entitlementStanding(record: EntitlementRecord, now: Date): EntitlementStanding {
  const total = record.package.kind === "sessions" ? record.package.sessions : null;
  return {
    state: entitlementState(record, now),
    sessionsTotal: total,
    sessionsUsed: record.sessionsUsed,
    sessionsReserved: record.sessionsBooked - record.sessionsUsed,
    sessionsRemaining: total === null ? null : total - record.sessionsBooked,
    validUntil: record.validUntil,
  };
}

/** هل على الطلب حق قائم يمنع إغلاق حادثة «رجع المال»؟ الساري الذي لم يبلغ نهايته فقط. */
export function isEntitlementOpen(
  record: Pick<EntitlementRecord, "status" | "validUntil">,
  now: Date,
): boolean {
  return entitlementState(record, now) === "active";
}
