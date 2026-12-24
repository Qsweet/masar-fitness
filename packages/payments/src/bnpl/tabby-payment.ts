import { parseMajorAmount } from "./amount";
import { ignore, incident, retry, type BnplExpectedOrder, type BnplVerifyFailure } from "./result";

/** مجموع قيود (captures أو refunds) من رد المزوّد نفسه. */
export interface TabbyLedger {
  readonly count: number;
  readonly totalMinor: number;
}

/** لقطة دفعة Tabby من `GET /api/v2/payments/{id}` (أو من رد التحصيل)، بلا أي قيمة من عندنا. */
export interface TabbyPaymentSnapshot {
  readonly id: string | null;
  /** بأحرف كبيرة؛ نص فارغ إن غابت. */
  readonly status: string;
  /** null: المبلغ غائب أو صيغته مرفوضة. */
  readonly amountMinor: number | null;
  readonly currency: string | null;
  readonly reference: string | null;
  /** null: القائمة موجودة لكن لا تُقرأ (ليست مصفوفة أو فيها مبلغ مرفوض). الغائبة = فارغة. */
  readonly captures: TabbyLedger | null;
  readonly refunds: TabbyLedger | null;
  /** `is_test` من رد المزوّد، أو null إن غاب. */
  readonly isTest: boolean | null;
}

export type TabbyDecision =
  | { readonly action: "settle" }
  | { readonly action: "capture" }
  | { readonly action: "stop"; readonly failure: BnplVerifyFailure };

const EMPTY_LEDGER: TabbyLedger = { count: 0, totalMinor: 0 };

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseLedger(value: unknown): TabbyLedger | null {
  if (value === undefined || value === null) return EMPTY_LEDGER;
  if (!Array.isArray(value)) return null;
  let totalMinor = 0;
  for (const entry of value) {
    const amountMinor = isRecord(entry) ? parseMajorAmount(entry.amount) : null;
    if (amountMinor === null) return null;
    totalMinor += amountMinor;
  }
  return { count: value.length, totalMinor };
}

/** يقرأ جسم رد Tabby إلى لقطة. null إن لم يكن كائن JSON. */
export function parseTabbyPayment(json: unknown): TabbyPaymentSnapshot | null {
  if (!isRecord(json)) return null;
  const order = isRecord(json.order) ? json.order : {};
  return {
    id: text(json.id),
    status: (text(json.status) ?? "").toUpperCase(),
    amountMinor: parseMajorAmount(json.amount),
    currency: text(json.currency),
    reference: text(order.reference_id),
    captures: parseLedger(json.captures),
    refunds: parseLedger(json.refunds),
    isTest: typeof json.is_test === "boolean" ? json.is_test : null,
  };
}

function isEmpty(ledger: TabbyLedger | null): boolean {
  return ledger?.count === 0;
}

/**
 * الحالات التي تُحسم بلا طلبنا لأن لا مال تحرّك فيها: `CREATED` (انتظار)، `REJECTED`/`EXPIRED`
 * (نهائية)، حالة غير معروفة، و`CLOSED` بلا تحصيل ولا استرداد (إلغاء؛ لا تفعيل أبدًا). null: يلزم الطلب.
 */
export function decideTabbyWithoutOrder(snapshot: TabbyPaymentSnapshot): BnplVerifyFailure | null {
  if (snapshot.status === "AUTHORIZED") return null;
  if (snapshot.status !== "CLOSED") {
    return ignore(`tabby_status_${snapshot.status || "unknown"}`);
  }
  return isEmpty(snapshot.captures) && isEmpty(snapshot.refunds)
    ? ignore("tabby_closed_without_capture")
    : null;
}

/** مطابقة الدفعة لطلبنا: العملة والمبلغ من رد المزوّد مقابل إجمالي طلبنا بالهللة. */
function mismatch(
  snapshot: TabbyPaymentSnapshot,
  expected: BnplExpectedOrder,
): BnplVerifyFailure | null {
  if (snapshot.currency !== "SAR") {
    return incident("tabby_invalid_payment_fields", "currency_mismatch");
  }
  if (snapshot.amountMinor === null || snapshot.amountMinor <= 0) {
    return incident("tabby_invalid_payment_fields", "amount_mismatch");
  }
  if (expected.currency !== "SAR") return incident("tabby_currency_mismatch", "currency_mismatch");
  if (snapshot.amountMinor !== expected.amountMinor) {
    return incident("tabby_amount_mismatch", "amount_mismatch");
  }
  return null;
}

/**
 * `AUTHORIZED` مع تحصيل قائم: المجموع الكامل حالة انتقالية قبل `CLOSED` (عابر، تُعاد القراءة)،
 * والجزئي لا يُحسم آليًّا (حادثة). في الحالين لا تحصيل ثانٍ.
 */
export function authorizedWithCaptures(
  captures: TabbyLedger,
  amountMinor: number,
): BnplVerifyFailure {
  return captures.totalMinor === amountMinor
    ? retry("tabby_capture_pending_close")
    : incident("tabby_authorized_with_captures", "capture_blocked");
}

function decideByLedger(
  snapshot: TabbyPaymentSnapshot,
  captures: TabbyLedger,
  expected: BnplExpectedOrder,
): TabbyDecision {
  if (snapshot.status === "CLOSED") {
    return captures.totalMinor === expected.amountMinor
      ? { action: "settle" }
      : { action: "stop", failure: incident("tabby_closed_partial_capture", "amount_mismatch") };
  }
  if (captures.count > 0) {
    // إشعار authorized مع captures تأكيد لا طلب تحصيل: لا نحصّل مرة ثانية
    return { action: "stop", failure: authorizedWithCaptures(captures, expected.amountMinor) };
  }
  return expected.payable
    ? { action: "capture" }
    : { action: "stop", failure: incident("tabby_order_not_payable", "late_payment_not_payable") };
}

/**
 * جدول قرار Tabby لحالتي `AUTHORIZED` و`CLOSED` (بعد `decideTabbyWithoutOrder`)، ومصدره رد المزوّد وحده:
 * أي عدم تطابق أو استرداد أو تحصيل ناقص ⇒ حادثة بلا تحصيل ولا تفعيل؛ `CLOSED` محصَّلة كاملةً ⇒ تسوية؛
 * `AUTHORIZED` بلا تحصيل وطلبنا قابل للدفع ⇒ تحصيل.
 */
export function decideTabby(
  snapshot: TabbyPaymentSnapshot,
  expected: BnplExpectedOrder,
): TabbyDecision {
  const failure = mismatch(snapshot, expected);
  if (failure !== null) return { action: "stop", failure };
  if (snapshot.captures === null || snapshot.refunds === null) {
    return { action: "stop", failure: incident("tabby_ledger_unreadable", "capture_blocked") };
  }
  if (snapshot.refunds.count > 0) {
    return { action: "stop", failure: incident("tabby_refunded", "provider_reversed") };
  }
  return decideByLedger(snapshot, snapshot.captures, expected);
}

/** هل رد المزوّد نفسه يثبت تحصيل المبلغ كاملًا: `CLOSED` ومجموع captures = المبلغ وبلا استرداد. */
export function isFullyCaptured(snapshot: TabbyPaymentSnapshot, amountMinor: number): boolean {
  return (
    snapshot.status === "CLOSED" &&
    snapshot.currency === "SAR" &&
    snapshot.amountMinor === amountMinor &&
    snapshot.captures?.totalMinor === amountMinor &&
    isEmpty(snapshot.refunds)
  );
}
