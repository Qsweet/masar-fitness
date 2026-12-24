import {
  effectiveOrderStatus,
  isDigitalEnrollmentActive,
  type DigitalFreezeFacts,
  type OrderStatus,
} from "@masar/domain";

/**
 * ما تعرضه صفحتا الدفع والحالة لطلب يلا ستارت (EA-063)، كما تفعل مراجعة طلب النادي (`review-view.ts`).
 * `pending` وحدها تُدفع. `ended`: مدفوع انتهت مدة وصوله. `inactive`: مدفوع لم يُفعَّل.
 */
export type PurchaseState =
  | "ready"
  | "pending"
  | "expired"
  | "cancelled"
  | "refunded"
  | "ended"
  | "inactive";

export type InactivePurchaseState = Exclude<PurchaseState, "ready" | "pending">;

export interface PurchaseFacts {
  readonly grantedAt: Date | null;
  readonly expiresAt: Date | null;
  readonly freeze: DigitalFreezeFacts | null;
  readonly order: { readonly status: OrderStatus; readonly expiresAt: Date };
}

const UNPAID: Readonly<Partial<Record<OrderStatus, PurchaseState>>> = {
  pending_payment: "pending",
  expired: "expired",
  cancelled: "cancelled",
  refunded: "refunded",
};

export function purchaseState(purchase: PurchaseFacts, now: Date): PurchaseState {
  const { grantedAt, expiresAt, freeze, order } = purchase;
  // المعلّق الذي بلغ مهلته منتهٍ وإن لم يُكتب ذلك بعد
  const state = UNPAID[effectiveOrderStatus(order.status, order.expiresAt, now)];
  if (state !== undefined) return state;
  if (isDigitalEnrollmentActive({ grantedAt, expiresAt, orderStatus: order.status, freeze }, now)) {
    return "ready";
  }
  return grantedAt === null ? "inactive" : "ended";
}
