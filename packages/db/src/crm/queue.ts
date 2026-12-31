/**
 * طابور أحداث نظام علاقات العملاء (القرار 168). الأحداث تُشتق من الجداول نفسها في كل دورة، فلا يُضاف شيء
 * إلى معاملة الدفع ولا إلى حفظ طلب الزائر: تعطل الربط لا يعطل بيعًا. المستقبِل يميّز المكرر بمعرّف الحدث، لذلك
 * الإعادة بعد نتيجة غامضة آمنة ولا يلزم حجز.
 */
import type { Db } from "../client";
import { abandonedOrders } from "./abandoned";
import { openIncidentsToReport } from "./incident";
import { installmentChanges } from "./installment";

export type CrmEvent =
  | "lead.created"
  | "order.paid"
  | "order.reversed"
  | "order.abandoned"
  | "order.incident"
  | "installment.updated";

export interface CrmQueueRow {
  readonly id: string;
  readonly event: CrmEvent;
  readonly entityId: string;
  /** المحاولات السابقة. */
  readonly attempts: number;
  readonly createdAt: Date;
}

export type CrmDelivery =
  | { readonly kind: "sent"; readonly status: number }
  | {
      readonly kind: "retry";
      readonly status: number | null;
      readonly reason: string;
      readonly at: Date;
    }
  | {
      readonly kind: "review" | "skipped";
      readonly status: number | null;
      readonly reason: string;
    };

const MS_PER_DAY = 86_400_000;
/** ما هو أقدم لا يُرسل عند أول تشغيل: المبيعات شهر، والزوار أسبوع (مدة التذكرة) فلا يُطلب الاتصال بمن مضى وقته. */
const ORDER_LOOKBACK_DAYS = 30;
const LEAD_LOOKBACK_DAYS = 7;

export interface CrmEnqueueOptions {
  /**
   * طلبات الخدمات (القرار 173) لا تُرسل حتى يُفتح هذا: النظام الآخر اليوم يضع طلبًا بلا اشتراك في المراجعة،
   * ومراجعته تقبل أي باقة فتكتبه اشتراكًا. يُفتح بعد أن يعرف النظام الآخر حالة «خدمة».
   */
  readonly includeServices?: boolean;
}

const WITHOUT_DIGITAL = ["digital_program"];
const WITHOUT_DIGITAL_AND_SERVICE = ["digital_program", "service"];

/**
 * يُدرج ما لم يُدرج، وطابعه بترتيب الوقوع: طلبات الزوار، والطلبات المدفوعة التي فيها غير البرنامج الرقمي (يلا ستارت ليس عضوية نادٍ)،
 * والطلبات التي عكس المزوّد دفعتها أو سُجّل استردادها كاملًا (القرار 214)، وبقية حوادث الدفع (`openIncidentsToReport`)، وتغيّر خطط التقسيط (`installmentChanges`)، وآخر طلب لم يُدفع لكل عميل بعد مهلته (`abandonedOrders`). يرجع عدد الجديد.
 */
export async function enqueueCrmEvents(
  db: Db,
  now: Date,
  options: CrmEnqueueOptions = {},
): Promise<number> {
  const hidden = options.includeServices === true ? WITHOUT_DIGITAL : WITHOUT_DIGITAL_AND_SERVICE;
  const since = new Date(now.getTime() - ORDER_LOOKBACK_DAYS * MS_PER_DAY);
  const leadsSince = new Date(now.getTime() - LEAD_LOOKBACK_DAYS * MS_PER_DAY);
  return db.$executeRaw`
    INSERT INTO crm_outbox (club_id, event, entity_id, next_attempt_at, created_at, updated_at)
    SELECT e.club_id, e.event, e.entity_id, ${now},
      ${now}::timestamptz + row_number() OVER (ORDER BY e.at, e.event) * interval '1 millisecond', ${now}
    FROM (
      SELECT l.club_id, 'lead.created' AS event, l.id AS entity_id, l.created_at AS at FROM lead_requests l
      WHERE l.created_at >= ${leadsSince}
      UNION ALL
      SELECT o.club_id, 'order.paid', o.id, o.paid_at FROM orders o
      WHERE o.paid_at >= ${since} AND EXISTS (
        SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.kind::text <> ALL(${hidden}))
      UNION ALL
      SELECT o.club_id, 'order.reversed', o.id, min(p.opened_at) FROM payment_incidents p
      JOIN orders o ON o.id = p.order_id
      WHERE p.kind = 'provider_reversed' AND p.opened_at >= ${since} AND o.paid_at IS NOT NULL
        AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.kind::text <> ALL(${hidden}))
      GROUP BY o.id
      UNION ALL
      SELECT o.club_id, 'order.reversed', o.id, o.refunded_at FROM orders o
      WHERE o.status = 'refunded' AND o.refunded_at >= ${since} AND o.paid_at IS NOT NULL
        AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.kind::text <> ALL(${hidden}))
      UNION ALL
      (${abandonedOrders(now)})
      UNION ALL
      (${openIncidentsToReport(since, hidden)})
      UNION ALL
      (${installmentChanges(since)})
    ) e
    ON CONFLICT (event, entity_id) DO NOTHING`;
}

/** بترتيب وقوعها: الطلب قبل تجديده، والدفع قبل عكسه. */
export async function dueCrmEvents(db: Db, now: Date, limit: number): Promise<CrmQueueRow[]> {
  const rows = await db.crmOutbox.findMany({
    where: { state: "pending", nextAttemptAt: { lte: now } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, event: true, entityId: true, attempts: true, createdAt: true },
  });
  return rows.map((row) => ({ ...row, event: row.event as CrmEvent }));
}

export async function recordCrmDelivery(
  db: Db,
  row: CrmQueueRow,
  result: CrmDelivery,
  now: Date,
): Promise<void> {
  await db.crmOutbox.updateMany({
    where: { id: row.id, state: "pending" },
    data: {
      state: result.kind === "retry" ? "pending" : result.kind,
      attempts: { increment: 1 },
      nextAttemptAt: result.kind === "retry" ? result.at : now,
      sentAt: result.kind === "sent" ? now : null,
      lastStatus: result.status,
      lastReason: result.kind === "sent" ? null : result.reason,
      updatedAt: now,
    },
  });
}

/** أمر يدوي بعد إصلاح السبب: ما ذهب إلى المراجعة يعود إلى الإرسال بعدد محاولات جديد. */
export async function requeueCrmReview(db: Db, now: Date): Promise<number> {
  const { count } = await db.crmOutbox.updateMany({
    where: { state: "review" },
    data: { state: "pending", attempts: 0, nextAttemptAt: now, createdAt: now, updatedAt: now },
  });
  return count;
}
