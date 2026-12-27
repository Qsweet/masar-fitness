import {
  isDigitalEnrollmentActive,
  paymentDisplayState,
  type DigitalFreezeFacts,
  type OrderStatus,
  type PaymentDisplayInput,
  type PaymentDisplayState,
} from "@masar/domain";

/**
 * ما تعرضه صفحتا الدفع والحالة لطلب يلا ستارت (EA-063). حالة الدفع من `paymentDisplayState` نفسها التي تعرض
 * بها صفحة طلب النادي، فلا تختلفان: طلب فاتت مهلته وله محاولة حيّة «نتحقق من دفعتك» لا «انتهت المهلة»، لأن
 * الخادم لا ينهيه وقد يصله الدفع بعد. `ended`: مدفوع انتهت مدة وصوله. `inactive`: مدفوع لم يُفعَّل.
 */
export type PurchaseState =
  | "ready"
  | "pay"
  | "resume"
  | "verifying"
  | "review"
  | "sales_closed"
  | "too_late"
  | "expired"
  | "cancelled"
  | "refunded"
  | "ended"
  | "inactive";

/** تنبيه `/online/payment`: نموذج هذا الطلب عاد بتوقيع آخر، فلا طلب ثانيًا (القرار 183). */
export const SIGNED_BEFORE = "signed_before";

/** الحالتان اللتان تعرضان زر الدفع. */
export type PayablePurchaseState = Extract<PurchaseState, "pay" | "resume">;
export type InactivePurchaseState = Exclude<PurchaseState, "ready" | PayablePurchaseState>;

export interface PurchaseFacts {
  readonly grantedAt: Date | null;
  readonly expiresAt: Date | null;
  readonly freeze: DigitalFreezeFacts | null;
  readonly order: { readonly status: OrderStatus; readonly expiresAt: Date };
}

export interface PurchasePayment extends Pick<
  PaymentDisplayInput,
  "liveAttempt" | "hasOpenIncident"
> {
  /** البيع المغلق يرفض البدء والإكمال، فلا يُعرض زر ينتهي بصفحة 404. */
  readonly salesOpen: boolean;
  /** يبقى قبل المهلة ما يكفي لإكمال الدفع. */
  readonly hasTime: boolean;
}

const ENTITLED: readonly OrderStatus[] = ["paid", "fulfilled", "partially_refunded"];

function unpaidState(
  display: PaymentDisplayState,
  status: OrderStatus,
  salesOpen: boolean,
): PurchaseState {
  if (display === "closed" || display === "paid") {
    return status === "refunded" ? "refunded" : "cancelled";
  }
  if (display === "unavailable") return salesOpen ? "too_late" : "sales_closed";
  if (display === "resume" && !salesOpen) return "verifying";
  return display;
}

export function purchaseState(
  purchase: PurchaseFacts,
  payment: PurchasePayment,
  now: Date,
): PurchaseState {
  const { grantedAt, expiresAt, freeze, order } = purchase;
  if (ENTITLED.includes(order.status)) {
    const access = { grantedAt, expiresAt, orderStatus: order.status, freeze };
    if (isDigitalEnrollmentActive(access, now)) return "ready";
    return grantedAt === null ? "inactive" : "ended";
  }
  const { liveAttempt, hasOpenIncident, salesOpen, hasTime } = payment;
  const display = paymentDisplayState({
    orderStatus: order.status,
    orderExpiresAt: order.expiresAt,
    now,
    liveAttempt,
    hasOpenIncident,
    canStart: salesOpen && hasTime,
  });
  return unpaidState(display, order.status, salesOpen);
}
