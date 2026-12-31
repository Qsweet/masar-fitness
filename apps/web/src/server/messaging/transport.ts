import "server-only";
import type { MessageOutcome } from "@masar/domain";
import type { Locale } from "@/i18n/locales";
import { sendClubNotice } from "@/server/crm/club-notice";
import { clubLinkConfigured, sendClubCode } from "@/server/crm/member-link";
import { previewShortcutsAllowed } from "@/server/preview-mode";
import { postMessage } from "./post-message";

export type CustomerMessageKind = "otp" | "order_receipt" | "abandoned_recovery" | "installment";
export type CustomerMessageChannel = "webhook" | "club" | "preview" | "unconfigured";

export interface CustomerMessageInput {
  readonly phoneE164: string;
  readonly text: string;
  readonly kind: CustomerMessageKind;
  /** رمز الدخول ولغته: واتساب النادي في نادارو يصوغ نصه بنفسه ليُخفى من المحادثات (القرار 219). */
  readonly login?: { readonly code: string; readonly locale: Locale };
  /** تنبيه قسط: يخرج من واتساب النادي حين لا بوابة. المعرّف ثابت في الإعادة فلا يصل العميل مرتين (القرار 220). */
  readonly notice?: { readonly id: string; readonly kind: string };
}

export interface CustomerMessageResult {
  readonly delivered: boolean;
  readonly channel: CustomerMessageChannel;
  /** نتيجة الاتصال بالبوابة: تميّز الفشل المؤكد عن الغامض. غائبة حين لم يجرِ اتصال. */
  readonly outcome?: MessageOutcome;
}

/** هل يمكن أن يخرج رمز دخول من هذا النشر أصلًا؟ حقيقة عن الإعداد لا عن المستلم. */
export function signInCodesAvailable(): boolean {
  return webhookUrl() !== null || previewShortcutsAllowed() || clubLinkConfigured();
}

const WEBHOOK_TIMEOUT_MS = 5_000;
const HTTP_OK = 200;

function webhookUrl(): string | null {
  const url = process.env.MESSAGING_WEBHOOK_URL?.trim();
  return url === undefined || url.length === 0 ? null : url;
}

/** القناة المتاحة الآن. `unconfigured`: لا بوابة، فلا تُحجز رسالة ولا تُحسب محاولة. */
export function customerMessageChannel(): CustomerMessageChannel {
  if (webhookUrl() !== null) {
    return "webhook";
  }
  return previewShortcutsAllowed() ? "preview" : "unconfigured";
}

/** قناة تنبيهات الأقساط: البوابة، وإلا واتساب النادي. بقية الرسائل لا تخرج منه. */
export function installmentChannel(): CustomerMessageChannel {
  const channel = customerMessageChannel();
  return channel === "unconfigured" && clubLinkConfigured() ? "club" : channel;
}

/** نتيجة تصلح لقرار الطابور، ومنها القناتان بلا اتصال. */
export function messageOutcome(result: CustomerMessageResult): MessageOutcome {
  if (result.outcome !== undefined) {
    return result.outcome;
  }
  return result.delivered
    ? { kind: "accepted", status: HTTP_OK }
    : { kind: "not_sent", reason: result.channel };
}

/**
 * بوابة إرسال رسائل العملاء الموحّدة (WhatsApp / SMS عبر Webhook موثّق مثل Unifonic أو Taqnyat أو WhatsApp Cloud).
 * - عند غياب `MESSAGING_WEBHOOK_URL` لا تدّعي الإرسال (Fail-Closed) إلا في معاينة مثبتة.
 * - في المعاينة المثبتة (`previewShortcutsAllowed`) تعيد `preview` لاختبار التدفق دون مزوّد خارجي.
 *   غياب `SITE_INDEXABLE=true` وحده لا يعدّ معاينة: نشر حقيقي غير مفهرس يبقى مغلقًا.
 */
export async function sendCustomerMessage(
  input: CustomerMessageInput,
): Promise<CustomerMessageResult> {
  const url = webhookUrl();
  if (url === null) {
    const channel = customerMessageChannel();
    if (channel === "unconfigured" && input.login !== undefined && clubLinkConfigured()) {
      const { code, locale } = input.login;
      return { delivered: await sendClubCode(input.phoneE164, code, locale), channel: "club" };
    }
    if (input.notice !== undefined && installmentChannel() === "club") {
      const { phoneE164, text, notice } = input;
      const outcome = await sendClubNotice({ ...notice, phoneE164, text });
      return { delivered: outcome.kind === "accepted", channel: "club", outcome };
    }
    return { delivered: channel === "preview", channel };
  }
  const token = process.env.MESSAGING_WEBHOOK_TOKEN?.trim();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token !== undefined && token.length > 0) {
    headers.Authorization = `Bearer ${token}`;
  }
  const outcome = await postMessage({
    url,
    headers,
    body: JSON.stringify({ phone: input.phoneE164, text: input.text, kind: input.kind }),
    timeoutMs: WEBHOOK_TIMEOUT_MS,
  });
  return { delivered: outcome.kind === "accepted", channel: "webhook", outcome };
}
