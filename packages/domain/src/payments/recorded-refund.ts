/**
 * تسجيل استرداد كلي أُعيد ماله عند المزوّد سلفًا (القرار 180). لا يقرر أهلية الاسترداد ولا يحرّك مالًا، فهو غير
 * انتقال `refund_full` المحجوب بها. لاشتراك النادي وباقة الخدمة ويلا ستارت (القرار 214).
 */
import type { ProductKind } from "../catalog/admin/sellable";
import { DomainError } from "../errors";
import { hasControlCharacters, sanitizeFreeText } from "../free-text";
import { err, ok, type Result } from "../result";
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

/** ما لحقه مسار يسحبه: الاشتراك، ومدة يلا ستارت، وحق الخدمة. */
export const REFUNDABLE_KINDS = ["membership", "digital_program", "service"] as const;
export type RefundableKind = (typeof REFUNDABLE_KINDS)[number];

export function isRefundableKind(kind: ProductKind | null): kind is RefundableKind {
  return REFUNDABLE_KINDS.some((known) => known === kind);
}

export interface RecordedRefundFacts {
  /** نوع السطر الأساسي. */
  readonly kind: ProductKind | null;
  readonly status: OrderStatus;
  /** إجمالي الطلب ناقص ما سُجل استرداده منه. */
  readonly remainingMinor: number;
}

const SETTLED: readonly OrderStatus[] = ["paid", "fulfilled", "partially_refunded"];

/** مدفوع لم يُسجَّل استرداده الكلي. */
export function isRefundableStatus(status: OrderStatus): boolean {
  return SETTLED.includes(status);
}

export function decideRecordedRefund(
  facts: RecordedRefundFacts,
): Result<RefundableKind, DomainError> {
  if (!isRefundableKind(facts.kind)) {
    return err(new DomainError("conflict", "refund.kind_unsupported"));
  }
  if (facts.status === "refunded") {
    return err(new DomainError("conflict", "refund.already_recorded"));
  }
  if (!isRefundableStatus(facts.status) || facts.remainingMinor <= 0) {
    return err(new DomainError("conflict", "refund.nothing_paid"));
  }
  return ok(facts.kind);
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
