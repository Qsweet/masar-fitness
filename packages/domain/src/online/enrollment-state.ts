import type { OrderStatus } from "../commerce/lifecycle/order-state";

/** حالات الطلب التي تُبقي اشتراك يلا ستارت الرقمي فعّالًا للوصول إلى البوابة. */
export const DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  "fulfilled",
  "paid",
  "partially_refunded",
];

export interface DigitalEnrollmentAccessFacts {
  readonly grantedAt: Date | null;
  readonly expiresAt: Date | null;
  readonly orderStatus: OrderStatus;
}

/**
 * القاعدة الموحّدة الوحيدة لتحديد صلاحية وصول المشترك إلى بوابة يلا ستارت الرقمية
 * (تُلغي تضارب حالات الطلب بين auth.ts و store.tsx و purchase-actions.ts).
 */
export function isDigitalEnrollmentActive(
  enrollment: DigitalEnrollmentAccessFacts,
  now: Date = new Date(),
): boolean {
  return (
    enrollment.grantedAt !== null &&
    enrollment.grantedAt.getTime() <= now.getTime() &&
    enrollment.expiresAt !== null &&
    enrollment.expiresAt.getTime() > now.getTime() &&
    DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES.includes(enrollment.orderStatus)
  );
}
