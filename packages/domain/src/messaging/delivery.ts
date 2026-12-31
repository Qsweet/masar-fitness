import { MAX_DELIVERY_ATTEMPTS, nextAttemptAt } from "../tracking/delivery";

/**
 * قرار ما بعد محاولة إرسال رسالة لعميل (القرار 148). يختلف عن طابور القياس في أمر واحد: المنصات تمنع
 * التكرار بمعرّف الحدث، أما بوابة الرسائل فلا نعرف لها مفتاحًا كهذا. لذلك ما قد يكون وصل لا يُعاد آليًا.
 */
export type MessageOutcome =
  | { readonly kind: "accepted"; readonly status: number }
  /** ردّت البوابة بغير القبول: 4xx رفض صريح، و5xx غامض. */
  | { readonly kind: "rejected"; readonly status: number }
  /** لم يخرج الطلب من عندنا (رفض اتصال، عنوان غير معروف، شهادة، أو عطل قبل الإرسال). */
  | { readonly kind: "not_sent"; readonly reason: string }
  /** لن تُقبل مهما أُعيدت (أوقف العميل رسائل النادي): يتابعها موظف. */
  | { readonly kind: "refused"; readonly reason: string }
  /** خرج الطلب ولم يصل رد: ربما قُبل. */
  | { readonly kind: "ambiguous"; readonly reason: string };

export type MessageDecision =
  | { readonly kind: "sent" }
  | { readonly kind: "retry"; readonly at: Date; readonly reason: string }
  | { readonly kind: "review"; readonly reason: string };

/** أقصى عمر لرسالة لم تُرسل: يغطي سياسة الإعادة كاملة (نحو 15 ساعة)، ويمنع إغراق عملاء قدامى بمتراكم. */
export const MESSAGE_MAX_AGE_HOURS = 24;

/** عملية توقفت بين الحجز والتسجيل: لا نعرف هل خرج الطلب. */
export const MESSAGE_INTERRUPTED = "interrupted";
export const MESSAGE_TOO_OLD = "too_old";
export const MESSAGE_INTERNAL_ERROR = "internal_error";

/** 5xx: خلل عند المزوّد أو وسيطه، وقد يكون بعد قبول الرسالة. لا توثيق عندنا يقول العكس. */
const SERVER_ERROR_REASON = /^http_5\d\d$/;
export const MESSAGE_TIMEOUT = "timeout";
export const MESSAGE_CONNECTION_LOST = "connection_lost";

const AMBIGUOUS_REASONS: ReadonlySet<string> = new Set([
  MESSAGE_TIMEOUT,
  MESSAGE_CONNECTION_LOST,
  MESSAGE_INTERRUPTED,
]);

/** هل قد تكون الرسالة وصلت رغم أنها في المراجعة؟ يحدد ما يُقال للموظف. */
export function isPossiblyDelivered(reason: string | null): boolean {
  return reason !== null && (AMBIGUOUS_REASONS.has(reason) || SERVER_ERROR_REASON.test(reason));
}

function reasonOf(outcome: Exclude<MessageOutcome, { kind: "accepted" }>): string {
  return outcome.kind === "rejected" ? `http_${String(outcome.status)}` : outcome.reason;
}

/**
 * `attempts` يشمل المحاولة التي انتهت للتو. الفشل المؤكد (ومنه 4xx: مفتاح خاطئ يصلحه المالك) يُعاد حتى
 * أقصى المحاولات ثم يذهب إلى المراجعة. الغامض، ومنه كل 5xx، إلى المراجعة فورًا.
 */
export function decideMessage(
  outcome: MessageOutcome,
  attempts: number,
  now: Date,
): MessageDecision {
  if (outcome.kind === "accepted") {
    return { kind: "sent" };
  }
  const reason = reasonOf(outcome);
  if (
    outcome.kind === "ambiguous" ||
    outcome.kind === "refused" ||
    isPossiblyDelivered(reason) ||
    attempts >= MAX_DELIVERY_ATTEMPTS
  ) {
    return { kind: "review", reason };
  }
  return { kind: "retry", at: nextAttemptAt(attempts, now), reason };
}
