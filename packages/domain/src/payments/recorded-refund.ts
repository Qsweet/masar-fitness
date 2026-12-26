/**
 * تسجيل استرداد كلي أُعيد ماله عند المزوّد سلفًا (القرار 180). لا يقرر أهلية الاسترداد ولا يحرّك مالًا، فهو غير
 * انتقال `refund_full` المحجوب بها. ليلا ستارت وحدها: اشتراك النادي له طلب مرتجعاته.
 */
import type { ProductKind } from "../catalog/admin/sellable";
import { DomainError } from "../errors";
import { hasControlCharacters, sanitizeFreeText } from "../free-text";
import { err, ok, type Result } from "../result";
import { DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES } from "../online/enrollment-state";
import type { OrderStatus } from "../commerce/lifecycle/order-state";

export const REFUND_REFERENCE_MIN_LENGTH = 3;
export const REFUND_REFERENCE_MAX_LENGTH = 120;
export const REFUND_REASON_MIN_LENGTH = 3;
export const REFUND_REASON_MAX_LENGTH = 500;

export interface RecordedRefund {
  /** رقم العملية كما يظهر عند المزوّد أو في كشف الحساب. */
  readonly reference: string;
  readonly reason: string;
}

export interface RecordedRefundFacts {
  readonly kind: ProductKind | null;
  readonly status: OrderStatus;
  /** إجمالي الطلب ناقص ما سُجل استرداده منه. */
  readonly remainingMinor: number;
}

export function decideRecordedRefund(facts: RecordedRefundFacts): Result<"record", DomainError> {
  if (facts.kind !== "digital_program") {
    return err(new DomainError("conflict", "refund.digital_only"));
  }
  if (facts.status === "refunded") {
    return err(new DomainError("conflict", "refund.already_recorded"));
  }
  if (
    !DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES.includes(facts.status) ||
    facts.remainingMinor <= 0
  ) {
    return err(new DomainError("conflict", "refund.nothing_paid"));
  }
  return ok("record");
}

function boundedText(
  raw: string,
  field: "reference" | "reason",
  { min, max }: { readonly min: number; readonly max: number },
): Result<string, DomainError> {
  const text = sanitizeFreeText(raw);
  return hasControlCharacters(raw) || text.length < min || text.length > max
    ? err(new DomainError("validation", `refund.${field}_invalid`, { field }))
    : ok(text);
}

export function parseRecordedRefund(raw: RecordedRefund): Result<RecordedRefund, DomainError> {
  const reference = boundedText(raw.reference, "reference", {
    min: REFUND_REFERENCE_MIN_LENGTH,
    max: REFUND_REFERENCE_MAX_LENGTH,
  });
  if (!reference.ok) return reference;
  const reason = boundedText(raw.reason, "reason", {
    min: REFUND_REASON_MIN_LENGTH,
    max: REFUND_REASON_MAX_LENGTH,
  });
  return reason.ok ? ok({ reference: reference.value, reason: reason.value }) : reason;
}
