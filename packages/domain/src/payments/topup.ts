/**
 * قرار شحن المحفظة بعد قراءة جلسته من المزوّد نفسه. خالص: لا شبكة ولا قاعدة. قواعده:
 * - الرصيد لا يُضاف إلا لدفعة `paid` بالمبلغ والعملة نفسيهما وبلا خصم من المزوّد.
 * - الدفعة المطابقة تُضاف ولو كان الشحن منتهيًا عندنا: المال الذي وصل لا يُهمل.
 * - لا يُنهى شحن إلا وجلسته مغلقة عند المزوّد وبلا مال فيها. الغامض يبقى معلّقًا.
 * - مال وصل ولا يطابق، أو أُعيد بعد الإضافة: تنبيه للإدارة بلا أي تغيير في الرصيد (قرار المالك).
 */
import type { IncidentKind, IncidentNote } from "./incident";
import type { ProviderPaymentSnapshot, ProviderSessionSnapshot } from "./snapshot";
import { paymentData, referenceProblem } from "./verify";

/** بترتيب CHECK القاعدة على `wallet_topups.status`. */
export type TopupStatus = "pending" | "settled" | "failed" | "expired";

export interface TopupFacts {
  readonly id: string;
  readonly status: TopupStatus;
  readonly provider: string;
  readonly providerSessionId: string | null;
  /** الدفعة التي أُضيف رصيدها، أو null ما دام غير مسوّى. */
  readonly providerPaymentId: string | null;
  readonly amountMinor: number;
  readonly currency: string;
}

export interface TopupDecision {
  /** الدفعة التي يُضاف بها الرصيد الآن، أو null. */
  readonly credit: ProviderPaymentSnapshot | null;
  /** يُنهى الشحن المعلّق بهذه الحالة، أو null فيبقى كما هو. */
  readonly close: "failed" | "expired" | null;
  readonly alerts: readonly IncidentNote[];
}

const UNCHANGED: TopupDecision = { credit: null, close: null, alerts: [] };

function alertOnly(...alerts: readonly IncidentNote[]): TopupDecision {
  return { ...UNCHANGED, alerts };
}

function note(kind: IncidentKind, payment: ProviderPaymentSnapshot): IncidentNote {
  return { kind, data: paymentData(payment) };
}

/** لماذا لا تصلح دفعة `paid` لهذا الشحن؟ null إن طابقته. */
function mismatchKind(topup: TopupFacts, payment: ProviderPaymentSnapshot): IncidentKind | null {
  if (payment.currency !== topup.currency) {
    return "currency_mismatch";
  }
  if (payment.couponApplied) {
    return "coupon_applied_by_provider";
  }
  return payment.amountMinor === topup.amountMinor ? null : "amount_mismatch";
}

/** شحن أُضيف رصيده: يُكشف عكس دفعته، أو دفعة ثانية على الجلسة نفسها. لا يُعاد شيء. */
function decideSettled(topup: TopupFacts, snapshot: ProviderSessionSnapshot): TopupDecision {
  const isOwn = (payment: ProviderPaymentSnapshot): boolean =>
    payment.paymentId === topup.providerPaymentId;
  const alerts: IncidentNote[] = [];
  const own = snapshot.payments.find(isOwn);
  if (own?.state === "refunded" || own?.state === "voided") {
    alerts.push(note("provider_reversed", own));
  }
  const extra = snapshot.payments.find((payment) => payment.state === "paid" && !isOwn(payment));
  if (extra !== undefined) {
    alerts.push(note("order_already_paid", extra));
  }
  return alertOnly(...alerts);
}

/** لا دفعة مدفوعة. يُنهى فقط ما أُغلقت جلسته بلا دفعة جارية أو مستردة. */
function decideUnpaid(topup: TopupFacts, snapshot: ProviderSessionSnapshot): TopupDecision {
  // «مستردة» قد تعني عند المزوّد استردادًا جزئيًا بقي معه مال لم يُضف: يراه موظف ولا يُنهى آليًّا
  const refunded = snapshot.payments.find((payment) => payment.state === "refunded");
  if (refunded !== undefined) {
    return alertOnly(note("provider_reversed", refunded));
  }
  const dead = snapshot.payments.every(({ state }) => state === "failed" || state === "voided");
  if (topup.status !== "pending" || snapshot.state !== "closed" || !dead) {
    return UNCHANGED;
  }
  return { ...UNCHANGED, close: snapshot.payments.length > 0 ? "failed" : "expired" };
}

export function decideTopup(topup: TopupFacts, snapshot: ProviderSessionSnapshot): TopupDecision {
  // الصف لا يحفظ بيئة المزوّد: مفتاح بيئة أخرى لا يجد الجلسة أصلًا، فتُقارن بيئتها بنفسها
  const problem = referenceProblem({ ...topup, providerMode: snapshot.mode }, snapshot);
  if (problem !== null) {
    const data = { reason: problem, providerSessionId: snapshot.sessionId };
    return alertOnly({ kind: "unknown_reference", data });
  }
  if (topup.status === "settled") {
    return decideSettled(topup, snapshot);
  }
  const paid = snapshot.payments.filter((payment) => payment.state === "paid");
  const matching = paid.find((payment) => mismatchKind(topup, payment) === null);
  if (matching !== undefined) {
    return { ...UNCHANGED, credit: matching };
  }
  const [wrong] = paid;
  if (wrong !== undefined) {
    return alertOnly(note(mismatchKind(topup, wrong) ?? "amount_mismatch", wrong));
  }
  return decideUnpaid(topup, snapshot);
}
