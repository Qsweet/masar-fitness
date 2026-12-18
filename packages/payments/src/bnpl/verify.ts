import { createHmac, timingSafeEqual } from "node:crypto";
import type { TabbyConfig, TamaraConfig } from "./config";

const HALALA_PER_SAR = 100;
const REQUEST_TIMEOUT_MS = 8_000;
const JWT_PARTS = 3;

export type BnplVerifyResult =
  | {
      readonly ok: true;
      readonly providerPaymentId: string;
      readonly orderReference: string;
      readonly amountMinor: number;
      readonly currency: "SAR";
    }
  | { readonly ok: false; readonly reason: string };

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * يتحقق من توقيع JWT HS256 الرسمي لإشعارات تمارا (`TAMARA_NOTIFICATION_TOKEN`) بزمن ثابت.
 */
export function verifyTamaraNotificationJwt(token: string, notificationToken: string): boolean {
  const parts = token.split(".");
  if (parts.length !== JWT_PARTS) return false;
  const [header, payload, sig] = parts;
  if (!header || !payload || !sig) return false;
  const expected = createHmac("sha256", notificationToken)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return safeEqualText(sig, expected);
}

/**
 * التحقق الخادمي الرسمي من دفعة Tabby عبر GET /api/v2/payments/{id} ثم Capture تلقائي عند AUTHORIZED.
 */
export async function verifyAndCaptureTabbyPayment(
  config: TabbyConfig,
  paymentId: string,
  fetcher: typeof fetch = fetch,
): Promise<BnplVerifyResult> {
  const safeId = encodeURIComponent(paymentId);
  const headers = {
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
  };
  try {
    const res = await fetcher(`https://api.tabby.ai/api/v2/payments/${safeId}`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, reason: `tabby_verify_http_${String(res.status)}` };
    const data = (await res.json()) as {
      id?: string;
      status?: string;
      amount?: string;
      currency?: string;
      order?: { reference_id?: string };
    };
    const status = (data.status ?? "").toUpperCase();
    if (status !== "AUTHORIZED" && status !== "CLOSED") {
      return { ok: false, reason: `tabby_status_${status || "unknown"}` };
    }
    const orderRef = data.order?.reference_id ?? "";
    const amountMinor = Math.round(Number(data.amount ?? "0") * HALALA_PER_SAR);
    if (!orderRef || data.currency !== "SAR" || amountMinor <= 0) {
      return { ok: false, reason: "tabby_invalid_payment_fields" };
    }
    if (status === "AUTHORIZED") {
      const cap = await fetcher(`https://api.tabby.ai/api/v2/payments/${safeId}/captures`, {
        method: "POST",
        headers,
        body: JSON.stringify({ amount: data.amount }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!cap.ok) return { ok: false, reason: `tabby_capture_http_${String(cap.status)}` };
    }
    return {
      ok: true,
      providerPaymentId: data.id ?? paymentId,
      orderReference: orderRef,
      amountMinor,
      currency: "SAR",
    };
  } catch {
    return { ok: false, reason: "tabby_verify_network_error" };
  }
}

/**
 * اعتماد طلب تمارا رسمياً عبر POST /orders/{orderId}/authorise بعد التحقق من توقيع JWT.
 */
export async function authoriseTamaraOrder(
  config: TamaraConfig,
  tamaraOrderId: string,
  expectedReference: string,
  expectedAmountMinor: number,
  fetcher: typeof fetch = fetch,
): Promise<BnplVerifyResult> {
  const base = config.sandbox ? "https://api-sandbox.tamara.co" : "https://api.tamara.co";
  const safeId = encodeURIComponent(tamaraOrderId);
  try {
    const res = await fetcher(`${base}/orders/${safeId}/authorise`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiToken}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, reason: `tamara_authorise_http_${String(res.status)}` };
    const data = (await res.json()) as { order_id?: string; status?: string };
    const status = (data.status ?? "").toLowerCase();
    if (status !== "authorised" && status !== "fully_captured") {
      return { ok: false, reason: `tamara_status_${status || "unknown"}` };
    }
    return {
      ok: true,
      providerPaymentId: data.order_id ?? tamaraOrderId,
      orderReference: expectedReference,
      amountMinor: expectedAmountMinor,
      currency: "SAR",
    };
  } catch {
    return { ok: false, reason: "tamara_authorise_network_error" };
  }
}
