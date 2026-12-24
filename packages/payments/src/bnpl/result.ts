import type { IncidentKind } from "@masar/domain";

export interface BnplVerifiedPayment {
  readonly ok: true;
  readonly providerPaymentId: string;
  readonly orderReference: string;
  readonly amountMinor: number;
  readonly currency: "SAR";
}

/**
 * مصير الفشل، ومنه رمز رد الإشعار:
 * `retry` عطل عابر (المزوّد يعيد الإرسال)، `ignore` حالة بلا إجراء، `unknown_order` لا طلب عندنا
 * يطابق الدفعة بعد، `incident` رفض دائم يحتاج قرار الإدارة (لا تحصيل ولا تفعيل).
 */
export type BnplVerifyFailure =
  | {
      readonly ok: false;
      readonly disposition: "retry" | "ignore" | "unknown_order";
      readonly reason: string;
    }
  | {
      readonly ok: false;
      readonly disposition: "incident";
      readonly reason: string;
      readonly incident: IncidentKind;
    };

export type BnplVerifyResult = BnplVerifiedPayment | BnplVerifyFailure;

/** طلبنا كما هو في قاعدتنا لحظة التحقق. `payable` = التسوية ستقبله (`pending_payment`). */
export interface BnplExpectedOrder {
  readonly reference: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly payable: boolean;
}

/** يجد طلبنا بالمرجع الذي في رد المزوّد نفسه. null إن لم يوجد. عطل القاعدة يُرمى. */
export type BnplOrderLookup = (orderReference: string) => Promise<BnplExpectedOrder | null>;

export function retry(reason: string): BnplVerifyFailure {
  return { ok: false, disposition: "retry", reason };
}

export function ignore(reason: string): BnplVerifyFailure {
  return { ok: false, disposition: "ignore", reason };
}

export function unknownOrder(reason: string): BnplVerifyFailure {
  return { ok: false, disposition: "unknown_order", reason };
}

export function incident(reason: string, kind: IncidentKind): BnplVerifyFailure {
  return { ok: false, disposition: "incident", reason, incident: kind };
}
