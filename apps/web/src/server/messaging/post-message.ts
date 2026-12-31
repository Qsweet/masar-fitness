import "server-only";
import { MESSAGE_CONNECTION_LOST, MESSAGE_TIMEOUT, type MessageOutcome } from "@masar/domain";

export interface MessageRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly timeoutMs: number;
  /** `error` يرفض التحويل، فلا يُحسب رد صفحة أخرى قبولًا. */
  readonly redirect?: "error" | "follow";
}

/**
 * أخطاء تقع قبل أن يخرج جسم الطلب: لم يستلم الطرف الآخر شيئًا بيقين. أي رمز غيرها (قطع اتصال بعد الإرسال
 * مثلًا) يُعد غامضًا، فالقائمة مغلقة عمدًا.
 */
const NOT_SENT_CODES: ReadonlySet<string> = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

/** `fetch` يلفّ خطأ الشبكة في `cause` ويحمل رمز النظام هناك. */
function networkCode(error: unknown): string | null {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && "code" in cause && typeof cause.code === "string"
    ? cause.code
    : null;
}

/** خطأ `fetch` كنتيجة إرسال. */
export function failureOutcome(error: unknown): MessageOutcome {
  // المهلة تشمل الاتصال والانتظار معًا ولا يفرّق بينهما `fetch`: غامضة دائمًا
  if (error instanceof Error && error.name === "TimeoutError") {
    return { kind: "ambiguous", reason: MESSAGE_TIMEOUT };
  }
  const code = networkCode(error);
  return code !== null && NOT_SENT_CODES.has(code)
    ? { kind: "not_sent", reason: code }
    : { kind: "ambiguous", reason: MESSAGE_CONNECTION_LOST };
}

/** يرسل ويصنّف النتيجة: قُبل، رُفض، لم يخرج، أو غامض. لا يرمي ولا يسجّل جسمًا ولا عنوانًا. */
export async function postMessage(request: MessageRequest): Promise<MessageOutcome> {
  try {
    const response = await fetch(request.url, {
      method: "POST",
      headers: { ...request.headers },
      body: request.body,
      redirect: request.redirect ?? "follow",
      signal: AbortSignal.timeout(request.timeoutMs),
    });
    return { kind: response.ok ? "accepted" : "rejected", status: response.status };
  } catch (error) {
    return failureOutcome(error);
  }
}

/** رمز رد البوابة إن ردّت. */
export function outcomeStatus(outcome: MessageOutcome): number | null {
  return "status" in outcome ? outcome.status : null;
}
