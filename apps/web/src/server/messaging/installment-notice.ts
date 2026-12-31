import "server-only";
import {
  claimInstallmentMessage,
  finishInstallmentMessage,
  runInstallmentPlans,
  sweepInstallmentMessages,
  type InstallmentMessageClaim,
  type InstallmentRunSummary,
  type MessageResult,
} from "@masar/db";
import { decideMessage, MESSAGE_INTERNAL_ERROR } from "@masar/domain";
import { installmentNoticeAr } from "@/i18n/dictionaries/installment-notice-ar";
import { installmentNoticeEn } from "@/i18n/dictionaries/installment-notice-en";
import { fill } from "@/i18n/fill";
import { getDb } from "@/server/db";
import { logger } from "@/server/logger";
import { clubOrigin } from "@/server/public-origin";
import { sarAmountText } from "./amount-text";
import type { MessageDispatchSummary } from "./order-receipt";
import { outcomeStatus } from "./post-message";
import { customerMessageChannel, messageOutcome, sendCustomerMessage } from "./transport";

type Notice = InstallmentMessageClaim["kind"];

export interface NoticeFacts {
  readonly kind: Notice;
  readonly sequence: number;
  readonly count: number;
  readonly amountMinor: number;
  readonly graceDays: number;
  readonly freezeDays: number;
  readonly customerName: string;
  readonly publicToken: string;
  readonly locale: string;
}

export function installmentNoticeText(facts: NoticeFacts): string {
  const isArabic = facts.locale === "ar";
  const copy = isArabic ? installmentNoticeAr : installmentNoticeEn;
  return fill(copy[facts.kind], {
    name: facts.customerName,
    n: String(facts.sequence),
    count: String(facts.count),
    amount: sarAmountText(facts.amountMinor),
    days: String(facts.kind === "due" ? facts.graceDays : facts.freezeDays),
    link: `${clubOrigin()}/${isArabic ? "ar" : "en"}/checkout/orders/${facts.publicToken}`,
  });
}

/** حال الخطة الذي يبقى فيه التنبيه صحيحًا. الإيصال ونهاية الاشتراك صحيحان دائمًا. */
const VALID_WHILE: Partial<Record<Notice, string>> = {
  due: "active",
  grace_ending: "active",
  suspended: "suspended",
};

/** null: سُدد القسط أو تغيّر حال الخطة بعد الإدراج، فلا يُطالَب العميل بما لم يعد عليه. */
async function prepare(
  claim: InstallmentMessageClaim,
): Promise<{ readonly phoneE164: string; readonly text: string } | null> {
  const { orderId, sequence, kind } = claim;
  const { order, installments, ...plan } = await getDb().installmentPlan.findUniqueOrThrow({
    where: { orderId },
    select: {
      status: true,
      graceDays: true,
      freezeDays: true,
      installments: { select: { sequence: true, amountMinor: true, paidAt: true } },
      order: {
        select: { customerName: true, customerPhoneE164: true, publicToken: true, locale: true },
      },
    },
  });
  const own = installments.find((item) => item.sequence === sequence);
  const required = VALID_WHILE[kind];
  if (own === undefined) {
    return null;
  }
  if (required !== undefined && (own.paidAt !== null || plan.status !== required)) {
    return null;
  }
  const { customerPhoneE164: phoneE164, ...buyer } = order;
  const { amountMinor } = own;
  const facts = { kind, sequence, count: installments.length, amountMinor, ...plan, ...buyer };
  return { phoneE164, text: installmentNoticeText(facts) };
}

type NoticeResult = MessageResult["decision"]["kind"] | "expired";

async function attempt(claim: InstallmentMessageClaim): Promise<MessageResult> {
  let message;
  try {
    message = await prepare(claim);
  } catch (error) {
    logger.error("installment.notice_prepare_failed", { orderId: claim.orderId, error });
    const outcome = { kind: "not_sent", reason: MESSAGE_INTERNAL_ERROR } as const;
    return { decision: decideMessage(outcome, claim.attempts, new Date()), status: null };
  }
  if (message === null) {
    return { decision: { kind: "skipped", reason: "no_longer_due" }, status: null };
  }
  const outcome = messageOutcome(await sendCustomerMessage({ ...message, kind: "installment" }));
  const decision = decideMessage(outcome, claim.attempts, new Date());
  return { decision, status: outcomeStatus(outcome) };
}

/** إن فشل التسجيل بعد الإرسال يبقى الصف `sending`، فينقله الكنس إلى المراجعة ولا يُعاد. */
async function deliver(claim: InstallmentMessageClaim): Promise<NoticeResult> {
  const result = await attempt(claim);
  const written = await finishInstallmentMessage(getDb(), claim, result, new Date());
  const { kind } = result.decision;
  if (!written || kind === "retry" || kind === "review") {
    const { orderId, sequence, attempts } = claim;
    const fields = { orderId, sequence, notice: claim.kind, attempts };
    logger.error("installment.notice_not_sent", { ...fields, result: written ? kind : "expired" });
  }
  return written ? kind : "expired";
}

/** أقصى رسائل لكل دورة: 50 × مهلة 5 ثوانٍ أقل من مهلة الوحدة. */
const NOTICE_BATCH = 50;

async function dispatchNotices(): Promise<MessageDispatchSummary> {
  const review = await sweepInstallmentMessages(getDb(), new Date());
  const counts = { sent: 0, retry: 0, review, skipped: 0, expired: 0 };
  const configured = customerMessageChannel() !== "unconfigured";
  for (let index = 0; configured && index < NOTICE_BATCH; index += 1) {
    const claim = await claimInstallmentMessage(getDb(), new Date());
    if (claim === null) {
      break;
    }
    counts[await deliver(claim)] += 1;
  }
  return { configured, ...counts };
}

export async function runInstallments(now: Date): Promise<{
  readonly plans: InstallmentRunSummary;
  readonly notices: MessageDispatchSummary;
}> {
  const plans = await runInstallmentPlans(getDb(), now, (orderId, error) => {
    logger.error("installment.plan_run_failed", { orderId, error });
  });
  return { plans, notices: await dispatchNotices() };
}
