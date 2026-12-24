import { createHmac, timingSafeEqual } from "node:crypto";
import { parseMajorAmount } from "./amount";
import type { TamaraConfig } from "./config";
import {
  incident,
  retry,
  type BnplVerifiedPayment,
  type BnplVerifyFailure,
  type BnplVerifyResult,
} from "./result";

const REQUEST_TIMEOUT_MS = 8_000;
const JWT_PARTS = 3;
const HTTP_CONFLICT = 409;
const HTTP_CLIENT_ERROR_MIN = 400;
const HTTP_SERVER_ERROR_MIN = 500;
const MS_PER_SECOND = 1000;
/** سماحية فرق الساعات عند فحص `exp`. */
const JWT_CLOCK_SKEW_SECONDS = 60;

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * صلاحية حمولة الرمز زمنيًّا. الوثيقة لا تنص أن `exp` موجود دائمًا، فالرمز بلا `exp` يبقى مقبولًا
 * بتوقيعه؛ أما `exp` الموجود فيجب أن يكون رقمًا لم يمضِ (مع سماحية الساعة).
 */
function isUnexpired(payloadPart: string, now: Date): boolean {
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return false;
  }
  if (!isRecord(payload)) return false;
  if (payload.exp === undefined) return true;
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return false;
  return now.getTime() / MS_PER_SECOND <= payload.exp + JWT_CLOCK_SKEW_SECONDS;
}

/**
 * يتحقق من رمز إشعار تمارا: توقيع HS256 بـ`TAMARA_NOTIFICATION_TOKEN` بمقارنة ثابتة الزمن، ثم `exp`.
 * التوقيع يُفحص أولًا، فلا تُقرأ حمولة رمز غير موقَّع.
 */
export function verifyTamaraNotificationJwt(
  token: string,
  notificationToken: string,
  now: Date = new Date(),
): boolean {
  const parts = token.split(".");
  if (parts.length !== JWT_PARTS) return false;
  const [header, payload, sig] = parts;
  if (!header || !payload || !sig) return false;
  const expected = createHmac("sha256", notificationToken)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return safeEqualText(sig, expected) && isUnexpired(payload, now);
}

interface TamaraCall {
  readonly orderUrl: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly fetcher: typeof fetch;
  readonly tamaraOrderId: string;
  readonly reference: string;
  readonly amountMinor: number;
}

const SETTLED_STATUSES: readonly string[] = ["authorised", "fully_captured"];
const PENDING_STATUSES: readonly string[] = ["new", "approved"];
const REVERSED_STATUSES: readonly string[] = [
  "canceled",
  "declined",
  "expired",
  "partially_refunded",
  "fully_refunded",
];

function statusOf(data: Readonly<Record<string, unknown>>): string {
  return typeof data.status === "string" ? data.status.toLowerCase() : "";
}

/** مبلغ من رد تمارا (`{amount, currency}`): يُقرأ، بالريال، ويساوي إجمالي طلبنا بالهللة. */
function amountFailure(amount: unknown, expectedMinor: number): BnplVerifyFailure | null {
  const money = isRecord(amount) ? amount : {};
  const amountMinor = parseMajorAmount(money.amount);
  if (amountMinor === null) return incident("tamara_amount_unverified", "amount_mismatch");
  if (money.currency !== "SAR") return incident("tamara_currency_mismatch", "currency_mismatch");
  return amountMinor === expectedMinor
    ? null
    : incident("tamara_amount_mismatch", "amount_mismatch");
}

function orderIdFailure(
  data: Readonly<Record<string, unknown>>,
  call: TamaraCall,
): BnplVerifyFailure | null {
  return typeof data.order_id === "string" && data.order_id !== call.tamaraOrderId
    ? incident("tamara_order_id_mismatch", "unknown_reference")
    : null;
}

/**
 * ربط طلب تمارا بطلبنا من جهة تمارا نفسها (`GET /orders/{order_id}`): `order_reference_id` يجب أن
 * يساوي مرجعنا، و`total_amount` إجمالينا. جسم الإشعار غير موقَّع فلا يُعتمد عليه في هذا الربط.
 */
function bindingFailure(
  order: Readonly<Record<string, unknown>>,
  call: TamaraCall,
): BnplVerifyFailure | null {
  if (order.order_reference_id !== call.reference) {
    return incident("tamara_reference_mismatch", "unknown_reference");
  }
  return orderIdFailure(order, call) ?? amountFailure(order.total_amount, call.amountMinor);
}

type TamaraRead =
  | { readonly ok: true; readonly status: string }
  | { readonly ok: false; readonly failure: BnplVerifyFailure };

export type TamaraOrderRead =
  | { readonly ok: true; readonly data: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly failure: BnplVerifyFailure };

type OrderCall = Pick<TamaraCall, "orderUrl" | "headers" | "fetcher">;

function orderCall(config: TamaraConfig, orderId: string, fetcher: typeof fetch): OrderCall {
  const base = config.sandbox ? "https://api-sandbox.tamara.co" : "https://api.tamara.co";
  return {
    orderUrl: `${base}/orders/${encodeURIComponent(orderId)}`,
    headers: { Authorization: `Bearer ${config.apiToken}`, "Content-Type": "application/json" },
    fetcher,
  };
}

/** GET /orders/{order_id}. كل فشل في القراءة عابر: لا حكم بلا رد المزوّد. */
async function readOrder(call: OrderCall): Promise<TamaraOrderRead> {
  try {
    const res = await call.fetcher(call.orderUrl, {
      method: "GET",
      headers: call.headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, failure: retry(`tamara_order_http_${String(res.status)}`) };
    const data: unknown = await res.json();
    return isRecord(data)
      ? { ok: true, data }
      : { ok: false, failure: retry("tamara_order_invalid_body") };
  } catch {
    return { ok: false, failure: retry("tamara_order_network_error") };
  }
}

/** قراءة طلب تمارا وحدها، بلا قرار ولا تفويض. */
export function fetchTamaraOrder(
  config: TamaraConfig,
  tamaraOrderId: string,
  fetcher: typeof fetch,
): Promise<TamaraOrderRead> {
  return readOrder(orderCall(config, tamaraOrderId, fetcher));
}

/** يقرأ الطلب من تمارا ويطابقه لطلبنا. */
async function readBoundOrder(call: TamaraCall): Promise<TamaraRead> {
  const read = await readOrder(call);
  if (!read.ok) return read;
  const failure = bindingFailure(read.data, call);
  return failure === null ? { ok: true, status: statusOf(read.data) } : { ok: false, failure };
}

function verified(call: TamaraCall): BnplVerifiedPayment {
  return {
    ok: true,
    providerPaymentId: call.tamaraOrderId,
    orderReference: call.reference,
    amountMinor: call.amountMinor,
    currency: "SAR",
  };
}

/** حكم حالة طلب مطابَق لم يُفوَّض بعد أو لا يُفوَّض: الانتظار عابر، وغيره حادثة. */
function unsettledStatus(status: string): BnplVerifyFailure {
  const reason = `tamara_status_${status || "unknown"}`;
  if (PENDING_STATUSES.includes(status)) return retry(reason);
  return incident(
    reason,
    REVERSED_STATUSES.includes(status) ? "provider_reversed" : "capture_blocked",
  );
}

/**
 * الحكم من قراءة تمارا وحدها (بعد 4xx أو رد تفويض لا يُقرأ مبلغه): مفوَّض أو محصَّل مطابق ⇒ تسوية.
 * الحساب مفعَّل عليه التفويض والتحصيل الآليان (القرار 141)، فقد تسبق تمارا نداءنا بين القراءة والتفويض.
 */
async function settleFromOrder(
  call: TamaraCall,
  refusal?: BnplVerifyFailure,
): Promise<BnplVerifyResult> {
  const read = await readBoundOrder(call);
  if (!read.ok) return read.failure;
  if (refusal !== undefined && PENDING_STATUSES.includes(read.status)) return refusal;
  return SETTLED_STATUSES.includes(read.status) ? verified(call) : unsettledStatus(read.status);
}

type AuthoriseOutcome =
  | { readonly kind: "done"; readonly result: BnplVerifyResult }
  /** يُعاد قراءة الطلب. `refusal`: رفض يبقى حادثة إن وجدته القراءة ما زال ينتظر التفويض. */
  | { readonly kind: "recheck"; readonly refusal?: BnplVerifyFailure };

function httpFailure(status: number): AuthoriseOutcome {
  const reason = `tamara_authorise_http_${String(status)}`;
  if (status === HTTP_CONFLICT) return { kind: "recheck" };
  const permanent = status >= HTTP_CLIENT_ERROR_MIN && status < HTTP_SERVER_ERROR_MIN;
  return permanent
    ? { kind: "recheck", refusal: incident(reason, "capture_blocked") }
    : { kind: "done", result: retry(reason) };
}

/** رد التفويض 2xx: المعرّف والحالة ثم `authorized_amount`. مبلغ لا يُقرأ ⇒ إعادة القراءة من تمارا. */
function judgeAuthorised(
  data: Readonly<Record<string, unknown>>,
  call: TamaraCall,
): AuthoriseOutcome {
  const idFailure = orderIdFailure(data, call);
  if (idFailure !== null) return { kind: "done", result: idFailure };
  const status = statusOf(data);
  if (!SETTLED_STATUSES.includes(status)) {
    return { kind: "done", result: retry(`tamara_status_${status || "unknown"}`) };
  }
  const failure = amountFailure(data.authorized_amount, call.amountMinor);
  if (failure?.reason === "tamara_amount_unverified") return { kind: "recheck" };
  return { kind: "done", result: failure ?? verified(call) };
}

/** POST /orders/{order_id}/authorise. 4xx ⇒ إعادة القراءة قبل أي حادثة؛ 5xx والشبكة عابر. */
async function postAuthorise(call: TamaraCall): Promise<AuthoriseOutcome> {
  try {
    const res = await call.fetcher(`${call.orderUrl}/authorise`, {
      method: "POST",
      headers: call.headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return httpFailure(res.status);
    const data: unknown = await res.json();
    return isRecord(data)
      ? judgeAuthorised(data, call)
      : { kind: "done", result: retry("tamara_authorise_invalid_body") };
  } catch {
    return { kind: "done", result: retry("tamara_authorise_network_error") };
  }
}

/**
 * يحسم طلب تمارا بعد إشعار `order_approved`، ومصدر الحكم ردود تمارا وحدها:
 * 1. `GET /orders/{order_id}` يربط الطلب بمرجعنا وإجمالينا **قبل** أي تفويض (عدم التطابق حادثة بلا تفويض).
 * 2. `approved` ⇒ `POST .../authorise` ثم مطابقة `status` و`authorized_amount` من الرد.
 * 3. مفوَّض سلفًا (تفويض آلي، أو إعادة بعد عطل عندنا)، أو 4xx، أو مبلغ لا يُقرأ ⇒ الحكم من القراءة.
 */
export async function authoriseTamaraOrder(
  config: TamaraConfig,
  tamaraOrderId: string,
  expectedReference: string,
  expectedAmountMinor: number,
  fetcher: typeof fetch = fetch,
): Promise<BnplVerifyResult> {
  const call: TamaraCall = {
    ...orderCall(config, tamaraOrderId, fetcher),
    tamaraOrderId,
    reference: expectedReference,
    amountMinor: expectedAmountMinor,
  };
  const read = await readBoundOrder(call);
  if (!read.ok) return read.failure;
  if (SETTLED_STATUSES.includes(read.status)) return verified(call);
  if (read.status !== "approved") return unsettledStatus(read.status);
  const outcome = await postAuthorise(call);
  return outcome.kind === "done" ? outcome.result : settleFromOrder(call, outcome.refusal);
}
