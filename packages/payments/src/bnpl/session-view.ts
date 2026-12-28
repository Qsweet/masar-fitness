/** لقطة دفعة تقسيط بلغة المحرك المحايدة. معرّف الدفعة عند تابي وتمارا هو نفسه مرجع جلستنا. */
import type { ProviderMode, ProviderPaymentSnapshot, ProviderSessionState } from "@masar/domain";
import { ProviderError, type BoundSession, type SessionView } from "../port";
import type { BnplVerifyFailure, BnplVerifyResult } from "./result";

/** ما يقوله المزوّد عن الدفعة، أو null: لا دفعة بعد (العميل لم يكمل، أو انتهت الجلسة بلا مال). */
export type BnplPaymentView = Pick<
  ProviderPaymentSnapshot,
  "state" | "amountMinor" | "currency" | "review" | "refundedMinor"
> | null;

export interface BnplReading {
  readonly provider: string;
  readonly reference: string;
  readonly mode: ProviderMode;
  readonly state: ProviderSessionState;
  readonly rawStatus: string;
  /** مرجع طلبنا كما حفظه المزوّد. */
  readonly orderReference: string | null;
  readonly payment: BnplPaymentView;
}

/**
 * الربط بمرجع الطلب: المزوّد يحفظ مرجعنا لا معرّف محاولتنا، فيُعتمد معرّف المحاولة إن طابق المرجع
 * الذي عنده مرجع طلبها. غير المطابق null، فيرفضه `decideVerification` بحادثة `unknown_reference`.
 */
export function toSessionView(reading: BnplReading, bound: BoundSession | null): SessionView {
  const { payment, reference } = reading;
  const matches = bound !== null && bound.orderReference === reading.orderReference;
  return {
    snapshot: {
      provider: reading.provider,
      sessionId: reference,
      mode: reading.mode,
      state: reading.state,
      rawStatus: reading.rawStatus,
      attemptId: matches ? bound.attemptId : null,
      payments:
        payment === null
          ? []
          : [
              {
                ...payment,
                paymentId: reference,
                sessionId: reference,
                rawStatus: reading.rawStatus,
                method: null,
                couponApplied: false,
              },
            ],
    },
    // لا يعيد المزوّدان رابط الصفحة عند القراءة: يُستعمل المحفوظ على المحاولة
    redirectUrl: null,
  };
}

/** فشل قراءة أو خطوة لم تُحسم: عابر، والمطابقة تعيد. الرمز ثابت من كودنا لا نص من المزوّد. */
export function readFailure(failure: BnplVerifyFailure): ProviderError {
  const kind = failure.disposition === "incident" ? "malformed_response" : "unreachable";
  return new ProviderError(kind, { code: failure.reason });
}

/** لقطة بعد خطوة التحصيل أو التفويض: مدفوعة، أو موسومة للمراجعة، أو null لما لم يُحسم بعد. */
export function afterCompletion(
  reading: BnplReading,
  result: BnplVerifyResult,
): BnplReading | null {
  const { payment } = reading;
  if (payment === null) {
    return null;
  }
  if (result.ok) {
    const { amountMinor, currency } = result;
    return { ...reading, payment: { state: "paid", amountMinor, currency } };
  }
  if (result.disposition !== "incident") {
    return null;
  }
  const review = { kind: result.incident, reason: result.reason };
  return { ...reading, payment: { ...payment, review } };
}

/** دفعة وافق عليها العميل وطلبها لم يعد يقبلها: لا تحصيل ولا تفويض، وحادثة. */
export function blockedCompletion(reading: BnplReading): BnplReading {
  const review = { kind: "late_payment_not_payable", reason: "bnpl_order_not_payable" } as const;
  return reading.payment === null
    ? reading
    : { ...reading, payment: { ...reading.payment, review } };
}
