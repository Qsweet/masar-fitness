/**
 * حذف طلبات الزوار بعد سنة (قرار المالك 2026-12-25، القرار 162). عابر للأندية، بدفعات محدودة، وإعادته بلا
 * أثر: ما بقي بعد حد الدورة يحذفه التشغيل التالي. يرجع العدد وحده: لا اسم ولا جوال في أي مخرج.
 */
import { leadRetentionCutoff } from "@masar/domain";
import type { Db } from "../client";

export const LEAD_PURGE_BATCH_SIZE = 500;
/** أقصى دفعات في التشغيل الواحد: عشرة آلاف صف على الأكثر، فلا معاملة طويلة ولا دورة بلا نهاية. */
export const LEAD_PURGE_MAX_BATCHES = 20;

export interface LeadPurgeOptions {
  readonly now: Date;
  readonly batchSize?: number;
  readonly maxBatches?: number;
}

export interface LeadPurgeResult {
  readonly deleted: number;
  /** true: بلغ التشغيل حدّه وقد يبقى مستحق للتشغيل التالي. */
  readonly more: boolean;
}

export async function purgeExpiredLeads(
  db: Db,
  options: LeadPurgeOptions,
): Promise<LeadPurgeResult> {
  const batchSize = options.batchSize ?? LEAD_PURGE_BATCH_SIZE;
  const maxBatches = options.maxBatches ?? LEAD_PURGE_MAX_BATCHES;
  const cutoff = leadRetentionCutoff(options.now);
  let deleted = 0;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const due = await db.leadRequest.findMany({
      where: { createdAt: { lt: cutoff } },
      orderBy: { createdAt: "asc" },
      take: batchSize,
      select: { id: true },
    });
    if (due.length === 0) {
      return { deleted, more: false };
    }
    const result = await db.leadRequest.deleteMany({
      where: { id: { in: due.map((row) => row.id) }, createdAt: { lt: cutoff } },
    });
    deleted += result.count;
    if (due.length < batchSize) {
      return { deleted, more: false };
    }
  }
  return { deleted, more: true };
}
