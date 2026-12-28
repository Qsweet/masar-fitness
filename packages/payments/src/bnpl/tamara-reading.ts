import type { ProviderMode } from "@masar/domain";
import { parseMajorAmount } from "./amount";
import type { BnplReading } from "./session-view";

export const TAMARA_PROVIDER_ID = "tamara";

type Json = Readonly<Record<string, unknown>>;
type Shape = Pick<BnplReading, "state" | "payment">;

function isRecord(value: unknown): value is Json {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** المبلغ غير المقروء صفر: ليس هللات موجبة، فلا يُسوّى به شيء أبدًا. */
function amountOf(value: unknown): { amountMinor: number; currency: string } {
  const amount = isRecord(value) ? value : {};
  return {
    amountMinor: parseMajorAmount(amount.amount) ?? 0,
    currency: typeof amount.currency === "string" ? amount.currency : "",
  };
}

/** إلغاء جزئي قبل التحصيل: الباقي أقل من الإجمالي، فيرفضه `markOrderPaid` بحادثة مبلغ. */
function remainingAfterCancel(data: Json) {
  const total = amountOf(data.total_amount);
  const cancelled = amountOf(data.canceled_amount);
  const remaining = cancelled.amountMinor === 0 ? 0 : total.amountMinor - cancelled.amountMinor;
  return { ...total, amountMinor: remaining };
}

type StatusReader = (data: Json) => Shape;

function refunded(status: string): StatusReader {
  const review = { kind: "provider_reversed", reason: `tamara_status_${status}` } as const;
  return (data) => {
    const total = amountOf(data.total_amount);
    const reported = amountOf(data.refunded_amount).amountMinor;
    // الجزئي بلا مبلغ مقروء يبقى غير معروف: لا يُفترض أنه كامل
    const whole = status === "fully_refunded" ? total.amountMinor : 0;
    const refundedMinor = reported || whole;
    const payment = { ...total, state: "refunded", review } as const;
    return {
      state: "closed",
      payment: refundedMinor === 0 ? payment : { ...payment, refundedMinor },
    };
  };
}

const paid: StatusReader = (data) => ({
  state: "closed",
  payment: { ...amountOf(data.total_amount), state: "paid" },
});

/**
 * الحالات الموثقة: docs.tamara.co/docs/online-order-status-flow. `authorised` تعدّها تمارا مدفوعة
 * («consider the order as paid»)، والتحصيل خطوة تسوية لحساب التاجر. غير الموثق لا يُخمَّن.
 */
const READERS: ReadonlyMap<string, StatusReader> = new Map<string, StatusReader>([
  ["new", () => ({ state: "open", payment: null })],
  [
    "approved",
    (data) => ({ state: "open", payment: { ...amountOf(data.total_amount), state: "authorized" } }),
  ],
  ["authorised", paid],
  ["fully_captured", paid],
  [
    "partially_captured",
    (data) => ({ state: "closed", payment: { ...amountOf(data.captured_amount), state: "paid" } }),
  ],
  [
    "updated",
    (data) => ({ state: "closed", payment: { ...remainingAfterCancel(data), state: "paid" } }),
  ],
  [
    "canceled",
    (data) => ({ state: "closed", payment: { ...amountOf(data.total_amount), state: "voided" } }),
  ],
  ["partially_refunded", refunded("partially_refunded")],
  ["fully_refunded", refunded("fully_refunded")],
  [
    "declined",
    (data) => ({ state: "closed", payment: { ...amountOf(data.total_amount), state: "failed" } }),
  ],
  ["expired", () => ({ state: "closed", payment: null })],
]);

function shape(status: string, data: Json): Shape {
  return READERS.get(status)?.(data) ?? { state: "indeterminate", payment: null };
}

/** null: معرّف الطلب في الرد غير الذي سألنا عنه. */
export function tamaraReading(
  data: Json,
  tamaraOrderId: string,
  mode: ProviderMode,
): BnplReading | null {
  if (typeof data.order_id === "string" && data.order_id !== tamaraOrderId) return null;
  const status = typeof data.status === "string" ? data.status.toLowerCase() : "";
  return {
    provider: TAMARA_PROVIDER_ID,
    reference: tamaraOrderId,
    mode,
    rawStatus: status || "unknown",
    orderReference: typeof data.order_reference_id === "string" ? data.order_reference_id : null,
    ...shape(status, data),
  };
}
