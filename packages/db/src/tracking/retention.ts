/**
 * تفريغ معرّفات القياس بعد مدة الاحتفاظ (القرار 90-6، ADMIN_A5_TRACKING §7.1). دفعات صغيرة متكررة
 * بـ`SKIP LOCKED`، والإعادة لا تغيّر شيئًا (ما فُرِّغ له `purged_at`). الـtrigger لا يقبل من التحديث إلا
 * هذا الانتقال بعينه، فلا يُعدَّل بهذا المسار غير المعرّفات. كل دفعة تُختار في CTE مُجسَّد يجري مرة واحدة:
 * داخل `IN` قد يعيده المخطِّط لكل صف فتتجاوز الدفعة حدها (ENG-093).
 */
import { retentionCutoff } from "@masar/domain";
import type { Db } from "../client";

export const PURGE_REASON = "retention_purged";

export interface PurgeOptions {
  readonly now: Date;
  readonly batchSize: number;
  /** حد الدفعات في التشغيل الواحد: الباقي للدورة التالية. */
  readonly maxBatches: number;
}

export interface PurgeSummary {
  readonly orders: number;
  readonly outbox: number;
}

/** دفعة واحدة من `order_tracking`: عدد ما فُرِّغ. الطلب أقدم من الحد بوقت إنشائه هو. */
async function purgeOrderBatch(db: Db, cutoff: Date, limit: number, now: Date): Promise<number> {
  return db.$executeRaw`
    WITH expired AS MATERIALIZED (
      SELECT ot.order_id FROM order_tracking ot JOIN orders o ON o.id = ot.order_id
      WHERE ot.purged_at IS NULL AND ot.created_at < ${cutoff} AND o.created_at < ${cutoff}
      ORDER BY ot.created_at LIMIT ${limit} FOR UPDATE OF ot SKIP LOCKED)
    UPDATE order_tracking t SET ga_client_id = NULL, ga_session_id = NULL, fbp = NULL, fbc = NULL,
      scid = NULL, ttp = NULL, obref = NULL, oppref = NULL, client_ip = NULL, user_agent = NULL, page_url = NULL,
      first_touch = tracking_scrub_touch(first_touch), last_touch = tracking_scrub_touch(last_touch),
      purged_at = ${now}
    FROM expired WHERE t.order_id = expired.order_id`;
}

/**
 * الطابور لا يحمل حمولة ولا جسم رد أصلًا (القرار 88-7). المعلّق لطلب فُرِّغ قياسه أو أُنشئ قبل الحد
 * يُغلق بسببه فلا يُبنى من طلب فُرِّغ، والسطر يبقى سجلًّا بالحالة والرمز. المحجوز الآن (رمز حجز ومهلة
 * لم تنقضِ) يُترك لمرسِله، وهو يسجّل السبب نفسه حين يجد الطلب مفرَّغًا.
 */
async function closeOutboxBatch(db: Db, cutoff: Date, limit: number, now: Date): Promise<number> {
  return db.$executeRaw`
    WITH closable AS MATERIALIZED (
      SELECT t.id FROM tracking_outbox t
      JOIN orders o ON o.id = t.order_id
      LEFT JOIN order_tracking ot ON ot.order_id = t.order_id
      WHERE t.status = 'pending' AND t.kind = 'live'
        AND (t.claim_token IS NULL OR t.next_attempt_at <= ${now})
        AND (ot.purged_at IS NOT NULL OR o.created_at < ${cutoff})
      LIMIT ${limit} FOR UPDATE OF t SKIP LOCKED)
    UPDATE tracking_outbox q SET status = 'dead', last_reason = ${PURGE_REASON}, claim_token = NULL,
      updated_at = ${now}
    FROM closable WHERE q.id = closable.id`;
}

/** يكرر الدفعة حتى تنقص عن سعتها أو يبلغ التشغيل حده: كل جملة قصيرة، فلا تبلغ مهلة الجملة (EA-081). */
async function runBatches(
  options: PurgeOptions,
  batch: (limit: number) => Promise<number>,
): Promise<number> {
  let total = 0;
  for (let index = 0; index < options.maxBatches; index += 1) {
    const changed = await batch(options.batchSize);
    total += changed;
    if (changed < options.batchSize) {
      break;
    }
  }
  return total;
}

export async function purgeExpiredTracking(db: Db, options: PurgeOptions): Promise<PurgeSummary> {
  const cutoff = retentionCutoff(options.now);
  const { now } = options;
  const orders = await runBatches(options, (limit) => purgeOrderBatch(db, cutoff, limit, now));
  const outbox = await runBatches(options, (limit) => closeOutboxBatch(db, cutoff, limit, now));
  return { orders, outbox };
}
