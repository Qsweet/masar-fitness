import "server-only";
import {
  claimOrderReceipt,
  finishOrderReceipt,
  sweepOrderReceipts,
  type MessageResult,
  type ReceiptClaim,
} from "@masar/db";
import { decideMessage, MESSAGE_INTERNAL_ERROR, type MessageDecision } from "@masar/domain";
import { getDb } from "@/server/db";
import { logger } from "@/server/logger";
import { receiptMessageText } from "./order-receipt-text";
import { outcomeStatus } from "./post-message";
import { customerMessageChannel, messageOutcome, sendCustomerMessage } from "./transport";

const ORDER_SELECT = {
  status: true,
  reference: true,
  publicToken: true,
  customerName: true,
  customerPhoneE164: true,
  totalMinor: true,
  firstPaymentMinor: true,
  locale: true,
  items: { select: { kind: true } },
} as const;

type ReceiptMessage =
  | {
      readonly kind: "message";
      readonly phoneE164: string;
      readonly text: string;
      readonly reference: string;
    }
  /** استُرد الطلب قبل أن يُرسل إيصاله. */
  | { readonly kind: "not_paid" };

async function prepareReceipt(orderId: string): Promise<ReceiptMessage> {
  const order = await getDb().order.findUniqueOrThrow({
    where: { id: orderId },
    select: ORDER_SELECT,
  });
  if (order.status !== "paid" && order.status !== "fulfilled") {
    return { kind: "not_paid" };
  }
  const { customerPhoneE164: phoneE164, reference } = order;
  return { kind: "message", phoneE164, text: receiptMessageText(order), reference };
}

function logFailure(claim: ReceiptClaim, decision: MessageDecision): void {
  if (decision.kind !== "sent") {
    const { orderId, attempts } = claim;
    const event = decision.kind === "retry" ? "order.receipt_retry" : "order.receipt_needs_review";
    logger.error(event, { orderId, attempts, reason: decision.reason });
  }
}

/** لم يخرج شيء من عندنا: فشل مؤكد يُعاد بالسياسة نفسها. */
async function recordInternalError(claim: ReceiptClaim, error: unknown): Promise<ReceiptResult> {
  const outcome = { kind: "not_sent", reason: MESSAGE_INTERNAL_ERROR } as const;
  const now = new Date();
  const decision = decideMessage(outcome, claim.attempts, now);
  logger.error("order.receipt_prepare_failed", { orderId: claim.orderId, error });
  return finish(claim, { decision, status: null }, null, now);
}

type ReceiptResult = MessageResult["decision"]["kind"] | "expired";

/** `expired`: انقضت مهلة الحجز أثناء الإرسال ونقل الكنس الصف إلى المراجعة، فالنتيجة لم تُكتب. */
async function finish(
  claim: ReceiptClaim,
  result: MessageResult,
  audit: { readonly channel: string; readonly reference: string } | null,
  now: Date,
): Promise<ReceiptResult> {
  if (await finishOrderReceipt(getDb(), claim, result, audit, now)) {
    return result.decision.kind;
  }
  const { orderId, attempts } = claim;
  logger.error("order.receipt_claim_expired", { orderId, attempts, result: result.decision.kind });
  return "expired";
}

/**
 * يرسل إيصالًا محجوزًا ويسجّل نتيجته. إن فشل التسجيل بعد الإرسال يُرمى ويبقى الصف `sending`، فينقله الكنس
 * إلى المراجعة («ربما وصل») ولا يُعاد.
 */
async function deliverReceipt(claim: ReceiptClaim): Promise<ReceiptResult> {
  let message: ReceiptMessage;
  try {
    message = await prepareReceipt(claim.orderId);
  } catch (error) {
    return recordInternalError(claim, error);
  }
  if (message.kind === "not_paid") {
    const decision = { kind: "skipped", reason: "order_not_paid" } as const;
    return finish(claim, { decision, status: null }, null, new Date());
  }
  const { phoneE164, text, reference } = message;
  const delivery = await sendCustomerMessage({ phoneE164, text, kind: "order_receipt" });
  const outcome = messageOutcome(delivery);
  const now = new Date();
  const decision = decideMessage(outcome, claim.attempts, now);
  logFailure(claim, decision);
  const audit = { channel: delivery.channel, reference };
  return finish(claim, { decision, status: outcomeStatus(outcome) }, audit, now);
}

/**
 * المحاولة الأولى فور التسوية (الإشعار، صفحة العودة، التقسيط، المحفظة). الصف أدرجته معاملة التسوية، والحجز
 * الذرّي يمنع إرسالين؛ وما لم يُرسل هنا، ومنه ما سوّته المطابقة الدورية، يرسله `runReceiptDispatch`.
 */
export async function dispatchOrderReceiptIfNeeded(orderId: string): Promise<void> {
  if (customerMessageChannel() === "unconfigured") {
    logger.error("order.receipt_not_configured", { orderId });
    return;
  }
  const claim = await claimOrderReceipt(getDb(), new Date(), orderId);
  if (claim !== null) {
    await deliverReceipt(claim);
  }
}

export interface MessageDispatchSummary {
  /** false: لا بوابة، فلم يُحجز شيء. */
  readonly configured: boolean;
  readonly sent: number;
  readonly retry: number;
  /** ما انتقل إلى المراجعة في هذه الدورة، ومنه ما نقله الكنس. */
  readonly review: number;
  readonly skipped: number;
  /** محاولات انقضى حجزها قبل تسجيل نتيجتها: صفوفها في المراجعة. */
  readonly expired: number;
}

/** أقصى رسائل لكل دورة: 50 × مهلة 5 ثوانٍ أقل من مهلة الوحدة. */
const RECEIPT_BATCH = 50;

/** دورة المؤقت: كنس، ثم صف واحد في كل مرة حتى يفرغ الطابور أو يبلغ الحد. */
export async function runReceiptDispatch(): Promise<MessageDispatchSummary> {
  const counts = {
    sent: 0,
    retry: 0,
    review: await sweepOrderReceipts(getDb(), new Date()),
    skipped: 0,
    expired: 0,
  };
  const configured = customerMessageChannel() !== "unconfigured";
  for (let index = 0; configured && index < RECEIPT_BATCH; index += 1) {
    const claim = await claimOrderReceipt(getDb(), new Date());
    if (claim === null) {
      break;
    }
    counts[await deliverReceipt(claim)] += 1;
  }
  return { configured, ...counts };
}
