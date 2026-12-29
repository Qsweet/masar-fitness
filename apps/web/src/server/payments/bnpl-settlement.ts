import "server-only";
import { getOrderPaymentSummary, markOrderPaid } from "@masar/db";
import { incidentKindForRejection, type IncidentKind } from "@masar/domain";
import type { BnplExpectedOrder, BnplVerifiedPayment, BnplVerifyFailure } from "@masar/payments";
import { getDb } from "../db";
import { logger } from "../logger";
import { dispatchOrderReceiptIfNeeded } from "../messaging/order-receipt";

export type BnplProvider = "tabby" | "tamara";

/** مصير معالجة الإشعار، ومنه رمز الرد في `bnpl-runtime`. */
export type BnplConclusion = "settled" | "ignored" | "incident" | "unknown_order" | "retry";

/** ما يلزم من طلبنا للمطابقة والحادثة، بلا أي بيانات شخصية. */
export interface BnplOrder {
  readonly id: string;
  readonly clubId: string;
  readonly reference: string;
  /** ينتظر الدفع وبلا محاولة حيّة عند أي مزوّد: شرط التحصيل والتفويض خارج المحرك. */
  readonly payable: boolean;
  readonly totalMinor: number;
  readonly currency: string;
  readonly paidProvider: string | null;
  readonly paidProviderPaymentId: string | null;
}

/** سياق السجل: المزوّد ومعرّف دفعته ومرجع طلبنا إن عُرف. لا اسم ولا جوال ولا سر. */
export interface BnplEventRef {
  readonly provider: BnplProvider;
  readonly providerPaymentId: string;
  readonly orderReference: string | null;
}

const ORDER_SELECT = {
  id: true,
  clubId: true,
  reference: true,
  status: true,
  totalMinor: true,
  currency: true,
  paidProvider: true,
  paidProviderPaymentId: true,
} as const;

/**
 * طلب جلسة تقسيط بلا محاولة (فُتحت قبل دخول المحرك). محاولة حيّة عند مزوّد آخر تجعله غير قابل: لا
 * نحصّل جلسة قديمة والعميل يدفع الطلب نفسه الآن بطريق آخر.
 */
export async function findBnplOrder(reference: string): Promise<BnplOrder | null> {
  const db = getDb();
  const order = await db.order.findUnique({ where: { reference }, select: ORDER_SELECT });
  if (order === null) return null;
  const { status, ...rest } = order;
  const pending = status === "pending_payment";
  const live = pending && (await getOrderPaymentSummary(db, order.id)).liveAttempt !== null;
  return { ...rest, payable: pending && !live };
}
export function toExpectedOrder(order: BnplOrder): BnplExpectedOrder {
  return {
    reference: order.reference,
    amountMinor: order.totalMinor,
    currency: order.currency,
    payable: order.payable,
  };
}

/**
 * يفتح حادثة دفع للإدارة بآلية `payment_incidents` القائمة (بلا محاولة: `attempt_id` فارغ، والتكرار
 * يمنعه فهرس `(order_id, kind, providerPaymentId)` الجزئي)، ويكتب سطر خطأ منظَّمًا. لا تفعيل ولا استرداد آلي بحادثة.
 */
export async function openBnplIncident(
  ref: BnplEventRef,
  order: BnplOrder,
  kind: IncidentKind,
  reason: string,
): Promise<void> {
  const data = { provider: ref.provider, providerPaymentId: ref.providerPaymentId, reason };
  const created = await getDb().paymentIncident.createMany({
    data: [{ clubId: order.clubId, orderId: order.id, kind, data, openedAt: new Date() }],
    skipDuplicates: true,
  });
  // count 0: للدفعة نفسها حادثة من النوع نفسه، مفتوحة أو أُغلقت. تُسجَّل باسم مميَّز كي لا تُطوى بصمت
  const event = created.count === 1 ? "payment.bnpl_incident" : "payment.bnpl_incident_deduped";
  logger.error(event, {
    provider: ref.provider,
    providerPaymentId: ref.providerPaymentId,
    orderReference: order.reference,
    reason,
    incident: kind,
  });
}

/** فشل التحقق ⇒ مصير: سجل مسموع لكل ما قد يكون مالًا بلا تفعيل، وحادثة للرفض الدائم. */
export async function concludeBnplFailure(
  ref: BnplEventRef,
  order: BnplOrder | null,
  failure: BnplVerifyFailure,
): Promise<BnplConclusion> {
  const fields = { ...ref, reason: failure.reason };
  if (failure.disposition === "ignore") {
    logger.info("payment.bnpl_webhook_ignored", fields);
    return "ignored";
  }
  if (failure.disposition === "retry") {
    logger.error("payment.bnpl_webhook_retry", fields);
    return "retry";
  }
  if (failure.disposition === "incident" && order !== null) {
    await openBnplIncident(ref, order, failure.incident, failure.reason);
    return "incident";
  }
  // لا طلب نعلّق عليه حادثة: سطر خطأ ورد غير 200 كي يعيد المزوّد الإرسال
  logger.error("payment.bnpl_unknown_order", fields);
  return "unknown_order";
}

/**
 * الإيصال أثر جانبي بعد تسوية ثابتة: عطله لا يقلب مصير الإشعار إلى 503 (المال تحرّك والاشتراك فُعّل، وعطل
 * دائم كرفض قيد كان سيجعل المزوّد يعيد بلا نهاية). يُسجَّل بالاسم والرمز فقط: رسالة الخطأ قد تحمل جوالًا.
 */
export async function sendBnplReceiptSafely(ref: BnplEventRef, orderId: string): Promise<void> {
  try {
    await dispatchOrderReceiptIfNeeded(orderId);
  } catch (error) {
    const errorCode =
      error instanceof Error && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;
    const errorName = error instanceof Error ? error.name : typeof error;
    logger.error("payment.bnpl_receipt_failed", { ...ref, errorName, errorCode });
  }
}

/**
 * يسوّي دفعة تحقق منها المزوّد. القرار كله لـ`markOrderPaid` (مرة واحدة لكل طلب، والإعادة بالدفعة نفسها
 * بلا كتابة). أي رفض (مبلغ، عملة، طلب منتهٍ، طلب مدفوع بدفعة أخرى، دفعة مستعملة) مالٌ بلا تفعيل: حادثة
 * وسطر خطأ، لا صمت. عطل القاعدة يُرمى ليرد المستدعي بما يجعل المزوّد يعيد.
 */
export async function settleVerifiedBnpl(
  provider: BnplProvider,
  payment: BnplVerifiedPayment,
): Promise<BnplConclusion> {
  const { providerPaymentId, orderReference, amountMinor, currency } = payment;
  const ref: BnplEventRef = { provider, providerPaymentId, orderReference };
  const order = await findBnplOrder(orderReference);
  if (order === null) {
    logger.error("payment.bnpl_unknown_order", { ...ref, reason: "order_not_found" });
    return "unknown_order";
  }
  const settled = await markOrderPaid(getDb(), {
    orderId: order.id,
    now: new Date(),
    actor: "provider",
    payment: { provider, providerPaymentId, amountMinor, currency },
  });
  if (!settled.ok) {
    const kind = incidentKindForRejection(settled.error.reason);
    if (kind === undefined) throw settled.error;
    await openBnplIncident(ref, order, kind, settled.error.reason);
    return "incident";
  }
  logger.info("payment.bnpl_settled", { ...ref, replayed: settled.value.replayed });
  await sendBnplReceiptSafely(ref, order.id);
  return "settled";
}
