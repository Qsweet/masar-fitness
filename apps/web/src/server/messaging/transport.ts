import "server-only";
import { previewShortcutsAllowed } from "@/server/preview-mode";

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

/** هل يمكن أن تخرج رسالة من هذا النشر أصلًا؟ حقيقة عن الإعداد لا عن المستلم. */
export function customerMessagingAvailable(): boolean {
  const url = process.env.MESSAGING_WEBHOOK_URL?.trim() ?? "";
  return url.length > 0 || previewShortcutsAllowed();
}

const WEBHOOK_TIMEOUT_MS = 5_000;

/**
 * بوابة إرسال رسائل العملاء الموحّدة (WhatsApp / SMS عبر Webhook موثّق مثل Unifonic أو Taqnyat أو WhatsApp Cloud).
 * - عند غياب `MESSAGING_WEBHOOK_URL` لا تدّعي الإرسال (Fail-Closed) إلا في معاينة مثبتة.
 * - في المعاينة المثبتة (`previewShortcutsAllowed`) تعيد `preview` لاختبار التدفق دون مزوّد خارجي.
 *   غياب `SITE_INDEXABLE=true` وحده لا يعدّ معاينة: نشر حقيقي غير مفهرس يبقى مغلقًا.
 */
export async function sendCustomerMessage(
  input: CustomerMessageInput,
): Promise<CustomerMessageResult> {
  const url = process.env.MESSAGING_WEBHOOK_URL?.trim();
  if (url === undefined || url.length === 0) {
    return previewShortcutsAllowed()
      ? { delivered: true, channel: "preview" }
      : { delivered: false, channel: "unconfigured" };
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
