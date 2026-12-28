import type { ProviderMode } from "@masar/domain";
import type { BnplPaymentView, BnplReading } from "./session-view";
import type { TabbyLedger, TabbyPaymentSnapshot } from "./tabby-payment";

export const TABBY_PROVIDER_ID = "tabby";

type Shape = Pick<BnplReading, "state" | "payment">;

/** `AUTHORIZED`: محجوز ينتظر التحصيل؛ محصَّل كاملًا انتقالي قبل `CLOSED`؛ والجزئي لا يُحسم آليًّا. */
function authorizedShape(
  amountMinor: number,
  currency: string,
  captures: TabbyLedger | null,
): Shape {
  const base = { amountMinor, currency };
  if (captures === null) {
    const review = { kind: "capture_blocked", reason: "tabby_ledger_unreadable" } as const;
    return { state: "open", payment: { ...base, state: "indeterminate", review } };
  }
  if (captures.count === 0) return { state: "open", payment: { ...base, state: "authorized" } };
  if (captures.totalMinor === amountMinor) {
    return { state: "open", payment: { ...base, state: "in_progress" } };
  }
  const review = { kind: "capture_blocked", reason: "tabby_authorized_with_captures" } as const;
  return { state: "open", payment: { ...base, state: "indeterminate", review } };
}

/**
 * `CLOSED`: المحصَّل هو المال الفعلي فيُمرَّر مبلغه خامًا (الجزئي يرفضه `markOrderPaid` بحادثة مبلغ)،
 * والمستردّ يُوسم للمراجعة، وبلا أي قيد إلغاء بلا مال.
 */
function closedPayment(snapshot: TabbyPaymentSnapshot): BnplPaymentView {
  const { captures, refunds } = snapshot;
  const currency = snapshot.currency ?? "";
  if (captures === null || refunds === null) {
    const review = { kind: "capture_blocked", reason: "tabby_ledger_unreadable" } as const;
    return { state: "indeterminate", amountMinor: snapshot.amountMinor ?? 0, currency, review };
  }
  const amountMinor = captures.totalMinor;
  if (refunds.count > 0) {
    const review = { kind: "provider_reversed", reason: "tabby_refunded" } as const;
    return { state: "refunded", amountMinor, currency, review, refundedMinor: refunds.totalMinor };
  }
  if (captures.count === 0) {
    return { state: "voided", amountMinor: snapshot.amountMinor ?? 0, currency };
  }
  return { state: "paid", amountMinor, currency };
}

/** الحالات الموثقة: docs.tabby.ai/pay-in-4-custom-integration/payment-statuses. غيرها لا يُخمَّن. */
function shape(snapshot: TabbyPaymentSnapshot): Shape {
  const amountMinor = snapshot.amountMinor ?? 0;
  const currency = snapshot.currency ?? "";
  switch (snapshot.status) {
    case "CREATED":
      return { state: "open", payment: null };
    case "AUTHORIZED":
      return authorizedShape(amountMinor, currency, snapshot.captures);
    case "CLOSED":
      return { state: "closed", payment: closedPayment(snapshot) };
    case "REJECTED":
      return { state: "closed", payment: { state: "failed", amountMinor, currency } };
    case "EXPIRED":
      return { state: "closed", payment: null };
    default:
      return { state: "indeterminate", payment: null };
  }
}

export function tabbyReading(
  snapshot: TabbyPaymentSnapshot,
  paymentId: string,
  configuredMode: ProviderMode,
): BnplReading {
  const reported: ProviderMode = snapshot.isTest === true ? "test" : "live";
  return {
    provider: TABBY_PROVIDER_ID,
    reference: paymentId,
    mode: snapshot.isTest === null ? configuredMode : reported,
    rawStatus: snapshot.status || "unknown",
    orderReference: snapshot.reference,
    ...shape(snapshot),
  };
}
