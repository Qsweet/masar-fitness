/**
 * استرداد الشراء في القياس (القراران 206 و208): كان الإيراد في GA4 يبقى كاملًا بعد إعادة المال. يُشتق من الجداول في
 * دورة المرسِل، فلا يُضاف شيء إلى معاملة الدفع ولا إلى تسجيل الاسترداد. المجموع المسترد أكبر المصدرين: صفوف `refunds`
 * المكتملة، وما قرأناه من المزوّد على الدفعة التي سوّت الطلب (إعادة دفعة مكررة لا تمس بيعته).
 *
 * كل حدث يغطي مدى من المجموع، ومداه في معرّفه: ‎`refund.<الطلب>.<من>-<إلى>`‎. الجزئي الثاني يبدأ من حيث انتهى
 * الأول، فلا يتكرر مال ولا يسقط؛ ولا مدى جديد وسابقه معلّق، فإن مات حمل التالي مبلغه. ولا يُدرج إلا لطلب سبق أن وصل شراؤه إلى GA4.
 */
import type { Db } from "../client";
import { PURCHASE_EVENT } from "./enqueue";

export const REFUND_EVENT = "refund";
const REFUND_PROVIDER = "ga4";
const MS_PER_HOUR = 3_600_000;
/** استرداد سُجّل قبل هذا لا يُرسل بأثر رجعي. */
const LOOKBACK_HOURS = 72;

/** عدد السطور المدرجة. القفل يمنع دورتين متزامنتين من إدراج مديين متداخلين. */
export async function enqueueRefundConversions(db: Db, now: Date): Promise<number> {
  const since = new Date(now.getTime() - LOOKBACK_HOURS * MS_PER_HOUR);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('tracking_refunds', 0))`;
    return tx.$executeRaw`
      INSERT INTO tracking_outbox (id, club_id, order_id, provider, event_name, event_id, kind, status,
        attempts, next_attempt_at, event_time, created_at, updated_at)
      SELECT gen_random_uuid(), sent.club_id, sent.order_id, sent.provider, ${REFUND_EVENT},
        'refund.' || sent.order_id::text || '.' || done.minor || '-' || back.minor,
        'live', 'pending', 0, ${now}, ${now}, ${now}, ${now}
      FROM (
        SELECT o.id AS order_id, LEAST(o.paid_amount_minor, max(returned.minor)) AS minor
        FROM (
          SELECT r.order_id, sum(r.amount_minor)::int AS minor FROM refunds r
          WHERE r.status = 'completed'
          GROUP BY r.order_id HAVING max(r.completed_at) >= ${since}
          UNION ALL
          SELECT a.order_id, a.refunded_minor FROM payment_attempts a
          JOIN orders paid ON paid.id = a.order_id AND paid.paid_provider = a.provider
            AND paid.paid_provider_payment_id = a.provider_payment_id
          WHERE a.refunded_minor IS NOT NULL
        ) returned JOIN orders o ON o.id = returned.order_id
        GROUP BY o.id
      ) back
      JOIN tracking_outbox sent ON sent.order_id = back.order_id AND sent.kind = 'live'
        AND sent.provider = ${REFUND_PROVIDER} AND sent.event_name = ${PURCHASE_EVENT}
        AND sent.status = 'sent'
      CROSS JOIN LATERAL (
        SELECT COALESCE(max(split_part(q.event_id, '-', 6)::int)
          FILTER (WHERE q.status IN ('pending', 'sent')), 0) AS minor
        FROM tracking_outbox q
        WHERE q.order_id = back.order_id AND q.kind = 'live' AND q.provider = ${REFUND_PROVIDER}
          AND q.event_name = ${REFUND_EVENT} AND q.event_id LIKE 'refund.%.%'
      ) done
      WHERE back.minor > done.minor AND NOT EXISTS (
        SELECT 1 FROM tracking_outbox old WHERE old.order_id = back.order_id AND old.kind = 'live'
          AND ((old.event_id = 'refund.' || back.order_id::text AND old.status = 'sent')
            OR (old.event_name = ${REFUND_EVENT} AND old.status = 'pending')))
      ON CONFLICT (club_id, provider, event_name, event_id) WHERE kind = 'live' DO NOTHING`;
  });
}

const RANGE = /\.(\d+)-(\d+)$/u;

/** مبلغ الحدث بالهللات من مداه، أو null لمعرّف بلا مدى: لا يُرسل مبلغ مفترض. */
export function refundMinorOf(eventId: string): number | null {
  const range = RANGE.exec(eventId);
  const minor = range === null ? 0 : Number(range[2]) - Number(range[1]);
  return minor > 0 ? minor : null;
}
