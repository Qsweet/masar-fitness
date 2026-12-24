import { minorToMajorText } from "./amount";
import type { TabbyConfig } from "./config";
import {
  incident,
  retry,
  unknownOrder,
  type BnplExpectedOrder,
  type BnplOrderLookup,
  type BnplVerifiedPayment,
  type BnplVerifyFailure,
  type BnplVerifyResult,
} from "./result";
import {
  authorizedWithCaptures,
  decideTabby,
  decideTabbyWithoutOrder,
  isFullyCaptured,
  parseTabbyPayment,
  type TabbyPaymentSnapshot,
} from "./tabby-payment";

export type {
  BnplExpectedOrder,
  BnplOrderLookup,
  BnplVerifiedPayment,
  BnplVerifyFailure,
  BnplVerifyResult,
} from "./result";
export { authoriseTamaraOrder, verifyTamaraNotificationJwt } from "./tamara-verify";

const REQUEST_TIMEOUT_MS = 8_000;
const HTTP_CONFLICT = 409;
const HTTP_CLIENT_ERROR_MIN = 400;
const HTTP_SERVER_ERROR_MIN = 500;
/** مفتاح منع تكرار التحصيل، مشتق من طلبنا لا من الساعة (وثيقة Tabby: `capture-{your_order_id}`). */
const CAPTURE_REFERENCE_PREFIX = "capture-";

interface TabbyCall {
  readonly paymentUrl: string;
  readonly paymentId: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly fetcher: typeof fetch;
}

type TabbyRead =
  | { readonly ok: true; readonly snapshot: TabbyPaymentSnapshot }
  | { readonly ok: false; readonly failure: BnplVerifyFailure };

/** GET /api/v2/payments/{id}. كل فشل في القراءة عابر: لا حكم بلا رد المزوّد. */
async function readTabbyPayment(call: TabbyCall): Promise<TabbyRead> {
  try {
    const res = await call.fetcher(call.paymentUrl, {
      method: "GET",
      headers: call.headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      return { ok: false, failure: retry(`tabby_verify_http_${String(res.status)}`) };
    }
    const snapshot = parseTabbyPayment(await res.json());
    if (snapshot === null) return { ok: false, failure: retry("tabby_verify_invalid_body") };
    if (snapshot.id !== null && snapshot.id !== call.paymentId) {
      const failure = incident("tabby_payment_id_mismatch", "unknown_reference");
      return { ok: false, failure };
    }
    return { ok: true, snapshot };
  } catch {
    return { ok: false, failure: retry("tabby_verify_network_error") };
  }
}

function tabbyCall(config: TabbyConfig, paymentId: string, fetcher: typeof fetch): TabbyCall {
  return {
    paymentUrl: `${config.apiBase}/api/v2/payments/${encodeURIComponent(paymentId)}`,
    paymentId,
    headers: { Authorization: `Bearer ${config.secretKey}`, "Content-Type": "application/json" },
    fetcher,
  };
}

/** قراءة دفعة Tabby وحدها، بلا قرار ولا تحصيل. */
export function fetchTabbyPayment(
  config: TabbyConfig,
  paymentId: string,
  fetcher: typeof fetch,
): Promise<TabbyRead> {
  return readTabbyPayment(tabbyCall(config, paymentId, fetcher));
}

interface CaptureAttempt {
  /** لقطة رد التحصيل إن كان 2xx وجسمه كائن JSON. */
  readonly snapshot: TabbyPaymentSnapshot | null;
  readonly reason: string;
  /** رفض دائم من المزوّد: 4xx غير 409 (409 قفل تزامن، و5xx والشبكة عابرة). */
  readonly permanent: boolean;
}

/** POST /captures بالمبلغ الكامل ومفتاح منع التكرار. لا يحكم بالنجاح: الحكم من حالة الدفعة. */
async function postTabbyCapture(
  call: TabbyCall,
  expected: BnplExpectedOrder,
): Promise<CaptureAttempt> {
  try {
    const res = await call.fetcher(`${call.paymentUrl}/captures`, {
      method: "POST",
      headers: call.headers,
      body: JSON.stringify({
        amount: minorToMajorText(expected.amountMinor),
        reference_id: `${CAPTURE_REFERENCE_PREFIX}${expected.reference}`,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      const permanent =
        res.status >= HTTP_CLIENT_ERROR_MIN &&
        res.status < HTTP_SERVER_ERROR_MIN &&
        res.status !== HTTP_CONFLICT;
      return { snapshot: null, reason: `tabby_capture_http_${String(res.status)}`, permanent };
    }
    const snapshot = parseTabbyPayment(await res.json());
    return { snapshot, reason: "tabby_capture_unconfirmed", permanent: false };
  } catch {
    return { snapshot: null, reason: "tabby_capture_network_error", permanent: false };
  }
}

function verified(call: TabbyCall, expected: BnplExpectedOrder): BnplVerifiedPayment {
  return {
    ok: true,
    providerPaymentId: call.paymentId,
    orderReference: expected.reference,
    amountMinor: expected.amountMinor,
    currency: "SAR",
  };
}

/**
 * يحصّل ثم يتحقق من رد المزوّد نفسه (`CLOSED` ومجموع captures = المبلغ)، لا من `res.ok`. إن لم يحسم
 * رد التحصيل (خطأ، 400/409، أو جسم ناقص) تُعاد قراءة الدفعة مرة ويُحكم بحالتها.
 */
async function captureAndConfirm(
  call: TabbyCall,
  expected: BnplExpectedOrder,
): Promise<BnplVerifyResult> {
  const attempt = await postTabbyCapture(call, expected);
  if (attempt.snapshot !== null && isFullyCaptured(attempt.snapshot, expected.amountMinor)) {
    return verified(call, expected);
  }
  const reread = await readTabbyPayment(call);
  if (!reread.ok) return reread.failure;
  if (isFullyCaptured(reread.snapshot, expected.amountMinor)) return verified(call, expected);
  return unconfirmedCapture(attempt, reread.snapshot, expected.amountMinor);
}

/**
 * التحصيل لم يثبت بعد إعادة القراءة. ما زالت `AUTHORIZED`: بتحصيل كامل ⇒ انتقالية (عابر)، بلا تحصيل ⇒
 * عابر (الإعادة آمنة بالمفتاح نفسه) إلا إن رفض المزوّد الطلب رفضًا دائمًا. غير ذلك لا يُحسم آليًّا.
 */
function unconfirmedCapture(
  attempt: CaptureAttempt,
  after: TabbyPaymentSnapshot,
  amountMinor: number,
): BnplVerifyFailure {
  const captures =
    after.status === "AUTHORIZED" && after.refunds?.count === 0 ? after.captures : null;
  if (captures === null) return incident(attempt.reason, "capture_failed");
  if (captures.count > 0) return authorizedWithCaptures(captures, amountMinor);
  return attempt.permanent ? incident(attempt.reason, "capture_failed") : retry(attempt.reason);
}

/**
 * التحقق الخادمي من دفعة Tabby بالترتيب الآمن: قراءة الدفعة من المزوّد، ثم مطابقتها لطلبنا (المرجع من
 * رد المزوّد، والمبلغ والعملة وقابلية الدفع من قاعدتنا) **قبل** أي تحصيل، ثم التحصيل والتحقق من أثره.
 * `ok: true` معناه أن رد المزوّد يثبت تحصيل إجمالي طلبنا كاملًا بلا استرداد.
 */
export async function verifyAndCaptureTabbyPayment(
  config: TabbyConfig,
  paymentId: string,
  lookupOrder: BnplOrderLookup,
  fetcher: typeof fetch = fetch,
): Promise<BnplVerifyResult> {
  const call = tabbyCall(config, paymentId, fetcher);
  const read = await readTabbyPayment(call);
  if (!read.ok) return read.failure;
  const early = decideTabbyWithoutOrder(read.snapshot);
  if (early !== null) return early;
  if (read.snapshot.reference === null) return unknownOrder("tabby_invalid_payment_fields");
  const expected = await lookupOrder(read.snapshot.reference);
  if (expected === null) return unknownOrder("tabby_order_not_found");
  const decision = decideTabby(read.snapshot, expected);
  if (decision.action === "stop") return decision.failure;
  return decision.action === "settle"
    ? verified(call, expected)
    : captureAndConfirm(call, expected);
}
