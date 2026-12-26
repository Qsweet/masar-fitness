import "server-only";
import {
  claimCancellationEmail,
  finishCancellationEmail,
  loadCancellationEmail,
  sweepCancellationEmails,
  type CancellationClaim,
  type MessageResult,
} from "@masar/db";
import { decideMessage, MESSAGE_INTERNAL_ERROR, type MessageOutcome } from "@masar/domain";
import { getDb } from "../db";
import { logger } from "../logger";
import { isResend, mailFromAs } from "../messaging/mail-provider";
import { outcomeStatus, postMessage } from "../messaging/post-message";
import { mailConfig } from "../online/config";
import { cancellationMail } from "./cancellation-text";

const MAIL_TIMEOUT_MS = 8_000;
/** أقصى رسائل لكل دورة: موعد كامل (35) وهامش، ومهلاتها أقل من مهلة الوحدة. */
const CANCELLATION_BATCH = 40;

type MailConfig = NonNullable<ReturnType<typeof mailConfig>>;

/** هل يخرج بريد من هذا النشر؟ بدونه يلغي الموظف كالمعتاد وتقول له اللوحة إن الرسالة لم تُرسل. */
export function cancellationMailConfigured(): boolean {
  return mailConfig() !== null;
}

/** null: أُغلقت الباقة بعد الإلغاء، فلا رسالة. */
async function send(mail: MailConfig, bookingId: string): Promise<MessageOutcome | null> {
  const order = await loadCancellationEmail(getDb(), bookingId);
  if (order === null) {
    return null;
  }
  const { sender, ...content } = cancellationMail(order);
  const body = isResend(mail.url)
    ? { from: mailFromAs(sender), to: [order.email], ...content }
    : { template: "masar_service_cancelled", email: order.email, ...content };
  return postMessage({
    url: mail.url,
    redirect: "error",
    headers: {
      Authorization: `Bearer ${mail.token}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `service_cancellation:${bookingId}`,
    },
    body: JSON.stringify(body),
    timeoutMs: MAIL_TIMEOUT_MS,
  });
}

async function attempt(mail: MailConfig, bookingId: string): Promise<MessageOutcome | null> {
  try {
    return await send(mail, bookingId);
  } catch (error) {
    // `postMessage` لا يرمي: العطل وقع قبل الإرسال (القاعدة أو الإعداد)
    logger.error("services.cancellation_mail_prepare_failed", { bookingId, error });
    return { kind: "not_sent", reason: MESSAGE_INTERNAL_ERROR };
  }
}

type DeliveryResult = MessageResult["decision"]["kind"] | "expired";

async function deliver(mail: MailConfig, claim: CancellationClaim): Promise<DeliveryResult> {
  const { bookingId, attempts } = claim;
  const outcome = await attempt(mail, bookingId);
  const now = new Date();
  const result: MessageResult =
    outcome === null
      ? { decision: { kind: "skipped", reason: "entitlement_closed" }, status: null }
      : { decision: decideMessage(outcome, attempts, now), status: outcomeStatus(outcome) };
  const { decision } = result;
  if (decision.kind === "retry" || decision.kind === "review") {
    const { kind, reason } = decision;
    logger.error("services.cancellation_mail_failed", { bookingId, attempts, next: kind, reason });
  }
  // false: انقضت مهلة الحجز أثناء الإرسال ونقل الكنس الصف إلى المراجعة
  return (await finishCancellationEmail(getDb(), claim, result, now)) ? decision.kind : "expired";
}

export interface CancellationDispatchSummary {
  /** false: لا بريد مضبوط، فلم تُحجز رسالة. */
  readonly configured: boolean;
  readonly sent: number;
  readonly retry: number;
  readonly review: number;
  readonly skipped: number;
  readonly expired: number;
}

/**
 * دورة واحدة: كنس، ثم رسالة في كل مرة. تجري بعد رد الإلغاء مباشرة، ويعيد مؤقت البريد ما بقي؛ الحجز الذرّي
 * يمنع إرسالين ولو تزامنتا.
 */
export async function runCancellationDispatch(): Promise<CancellationDispatchSummary> {
  const mail = mailConfig();
  const review = await sweepCancellationEmails(getDb(), new Date());
  const counts = { sent: 0, retry: 0, review, skipped: 0, expired: 0 };
  for (let index = 0; mail !== null && index < CANCELLATION_BATCH; index += 1) {
    const claim = await claimCancellationEmail(getDb(), new Date());
    if (claim === null) {
      break;
    }
    counts[await deliver(mail, claim)] += 1;
  }
  return { configured: mail !== null, ...counts };
}
