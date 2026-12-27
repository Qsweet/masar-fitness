/**
 * استرداد الشراء في القياس (القرار 206): كان الإيراد في GA4 يبقى كاملًا بعد إعادة المال. يُشتق من الجداول في دورة
 * المرسِل، فلا يُضاف شيء إلى معاملة الدفع ولا إلى تسجيل الاسترداد. المصدران: صف `refunds` مكتمل، أو حادثة عكس
 * من المزوّد على الدفعة التي سوّت الطلب (إعادة دفعة مكررة لا تمس بيعته). لا يُدرج إلا لطلب سبق أن وصل شراؤه إلى GA4، ومرة واحدة لكل طلب.
 */
import type { IncidentKind } from "@masar/domain";
import type { Db } from "../client";
import { PURCHASE_EVENT } from "./enqueue";

export const REFUND_EVENT = "refund";
const REFUND_PROVIDER = "ga4";
const REVERSED: IncidentKind = "provider_reversed";
const MS_PER_HOUR = 3_600_000;
/** GA4 لا يقبل حدثًا أقدم من 72 ساعة. */
const LOOKBACK_HOURS = 72;
/** حالتا المزوّد اللتان تعنيان أن الدفعة عادت كاملة. غيرهما قد يكون جزءًا، فلا يُفترض مبلغه. */
const FULLY_REVERSED: readonly unknown[] = ["voided", "fully_refunded"];

/** عدد السطور المدرجة. */
export async function enqueueRefundConversions(db: Db, now: Date): Promise<number> {
  const since = new Date(now.getTime() - LOOKBACK_HOURS * MS_PER_HOUR);
  return db.$executeRaw`
    INSERT INTO tracking_outbox (id, club_id, order_id, provider, event_name, event_id, kind, status,
      attempts, next_attempt_at, event_time, created_at, updated_at)
    SELECT gen_random_uuid(), sent.club_id, sent.order_id, sent.provider, ${REFUND_EVENT},
      'refund.' || sent.order_id::text, 'live', 'pending', 0, ${now}, back.at, ${now}, ${now}
    FROM (
      SELECT order_id, min(at) AS at FROM (
        SELECT r.order_id, r.completed_at AS at FROM refunds r
        WHERE r.status = 'completed' AND r.completed_at >= ${since}
        UNION ALL
        SELECT p.order_id, p.opened_at FROM payment_incidents p
        JOIN orders o ON o.id = p.order_id
          AND o.paid_provider_payment_id = p.data ->> 'providerPaymentId'
        WHERE p.kind = ${REVERSED} AND p.opened_at >= ${since}
      ) returned GROUP BY order_id
    ) back
    JOIN tracking_outbox sent ON sent.order_id = back.order_id AND sent.kind = 'live'
      AND sent.provider = ${REFUND_PROVIDER} AND sent.event_name = ${PURCHASE_EVENT}
      AND sent.status = 'sent'
    ON CONFLICT (club_id, provider, event_name, event_id) WHERE kind = 'live' DO NOTHING`;
}

function amountOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function reversedMinor(data: unknown): number | null {
  if (typeof data !== "object" || data === null) {
    return null;
  }
  const { refundedMinor, amountMinor, providerStatus } = data as Record<string, unknown>;
  return (
    amountOf(refundedMinor) ??
    (FULLY_REVERSED.includes(providerStatus) ? amountOf(amountMinor) : null)
  );
}

/** ما عاد من مال الطلب بالهللات، أو null إن لم يُعرف كم عاد: لا يُرسل مبلغ مفترض. */
export async function loadRefundedMinor(db: Db, orderId: string): Promise<number | null> {
  const { _sum: sum } = await db.refund.aggregate({
    where: { orderId, status: "completed" },
    _sum: { amountMinor: true },
  });
  if (sum.amountMinor !== null) {
    return amountOf(sum.amountMinor);
  }
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { paidProviderPaymentId: true },
  });
  const paymentId = order?.paidProviderPaymentId ?? null;
  if (paymentId === null) {
    return null;
  }
  const incident = await db.paymentIncident.findFirst({
    where: {
      orderId,
      kind: REVERSED,
      data: { path: ["providerPaymentId"], equals: paymentId },
    },
    orderBy: { openedAt: "asc" },
    select: { data: true },
  });
  return reversedMinor(incident?.data);
}
