import type { OrderStatus } from "../commerce/lifecycle/order-state";
import { DomainError } from "../errors";
import { err, ok, type Result } from "../result";
import {
  digitalFreezeState,
  effectiveDigitalExpiry,
  type DigitalFreezeDays,
  type DigitalFreezeFacts,
} from "./enrollment-freeze";

/** حالات الطلب التي تُبقي اشتراك يلا ستارت الرقمي فعّالًا للوصول إلى البوابة. */
export const DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  "fulfilled",
  "paid",
  "partially_refunded",
];

/**
 * حالة الطلب التي تحكم وصول الحساب كله (القرار 180): استرداد الطلب الأول لا يغلق أيامًا دفعها تجديد، ولا العكس.
 */
export function digitalAccountStatus(
  own: OrderStatus,
  renewals: readonly OrderStatus[],
): OrderStatus {
  const standing = [own, ...renewals].find((status) =>
    DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES.includes(status),
  );
  return standing ?? own;
}

export interface DigitalEnrollmentAccessFacts {
  readonly grantedAt: Date | null;
  /** النهاية المخزَّنة؛ رصيد التجميد المفتوح يُحسب من `freeze`. */
  readonly expiresAt: Date | null;
  /** لحساب فيه تجديد: `digitalAccountStatus`. */
  readonly orderStatus: OrderStatus;
  readonly freeze: DigitalFreezeFacts | null;
}

/**
 * القاعدة الموحّدة الوحيدة لسريان اشتراك يلا ستارت: الدخول وصفحة الحساب. المجمَّد اشتراكه سارٍ، أما شاشات
 * البرنامج فيحكمها `canOpenDigitalProgram`. شرط قاعدة البيانات المكافئ: `activeDigitalEnrollmentWhere`.
 */
export function isDigitalEnrollmentActive(
  enrollment: DigitalEnrollmentAccessFacts,
  now: Date = new Date(),
): boolean {
  return (
    enrollment.grantedAt !== null &&
    enrollment.grantedAt.getTime() <= now.getTime() &&
    enrollment.expiresAt !== null &&
    effectiveDigitalExpiry(enrollment.expiresAt, enrollment.freeze, now).getTime() >
      now.getTime() &&
    DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES.includes(enrollment.orderStatus)
  );
}

/** شاشات البرنامج وإجراءاته: اشتراك سارٍ وغير مجمَّد الآن (القرار 138). */
export function canOpenDigitalProgram(
  enrollment: DigitalEnrollmentAccessFacts,
  now: Date = new Date(),
): boolean {
  return (
    isDigitalEnrollmentActive(enrollment, now) &&
    digitalFreezeState(enrollment.freeze, now) !== "active"
  );
}

/** `replay`: الطلب نفسه أُرسل مرتين والتجميد قائم؛ لا يُكتب شيء. */
export type DigitalFreezeStart = "start" | "replay";

/** مرة واحدة لكل اشتراك، ولا يبدأ إلا واشتراكه سارٍ. */
export function decideDigitalFreezeStart(
  enrollment: DigitalEnrollmentAccessFacts,
  requestedDays: DigitalFreezeDays,
  now: Date,
): Result<DigitalFreezeStart, DomainError> {
  if (!isDigitalEnrollmentActive(enrollment, now)) {
    return err(new DomainError("conflict", "digital_freeze.enrollment_inactive"));
  }
  if (enrollment.freeze === null) return ok("start");
  const sameRequest =
    enrollment.freeze.requestedDays === requestedDays &&
    digitalFreezeState(enrollment.freeze, now) === "active";
  return sameRequest
    ? ok("replay")
    : err(new DomainError("conflict", "digital_freeze.already_used"));
}
