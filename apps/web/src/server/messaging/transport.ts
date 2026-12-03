import "server-only";

export type CustomerMessageKind = "otp" | "order_receipt" | "abandoned_recovery";

export interface CustomerMessageInput {
  readonly phoneE164: string;
  readonly text: string;
  readonly kind: CustomerMessageKind;
}

export interface CustomerMessageResult {
  readonly delivered: boolean;
  readonly channel: "webhook" | "preview" | "unconfigured";
}

const WEBHOOK_TIMEOUT_MS = 5_000;

/**
 * بوابة إرسال رسائل العملاء الموحّدة (WhatsApp / SMS عبر Webhook موثّق مثل Unifonic أو Taqnyat أو WhatsApp Cloud).
 * - في الإنتاج (`SITE_INDEXABLE=true`): لا تدّعي الإرسال عند غياب `MESSAGING_WEBHOOK_URL` (Fail-Closed).
 * - في المعاينة: تعيد `preview` لتسهيل اختبار التدفق دون مزوّد خارجي.
 */
export async function sendCustomerMessage(
  input: CustomerMessageInput,
): Promise<CustomerMessageResult> {
  const url = process.env.MESSAGING_WEBHOOK_URL?.trim();
  if (url === undefined || url.length === 0) {
    if (process.env.SITE_INDEXABLE === "true") {
      return { delivered: false, channel: "unconfigured" };
    }
    return { delivered: true, channel: "preview" };
  }
  const token = process.env.MESSAGING_WEBHOOK_TOKEN?.trim();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token !== undefined && token.length > 0) {
    headers.Authorization = `Bearer ${token}`;
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        phone: input.phoneE164,
        text: input.text,
        kind: input.kind,
      }),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    return { delivered: res.ok, channel: "webhook" };
  } catch {
    return { delivered: false, channel: "webhook" };
  }
}
