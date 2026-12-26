import type { Db } from "../client";
import { Prisma } from "../generated/prisma/client";
import { assertTestDatabase } from "./reset-database";

/** جداول الطوابير والدفعات التي يُختبر حدّها وإحصاءاتها قديمة. */
export type BatchTable =
  | "digital_delivery"
  | "order_receipts"
  | "order_tracking"
  | "rate_limit_counters"
  | "service_cancellation_emails"
  | "tracking_outbox";

/**
 * يثبّت إحصاءات الجدول على ما فيه الآن. يُنادى وفيه صف أو لا صف ثم تُدرج البقية، فيبقى تقدير المخطِّط صغيرًا
 * كما يحدث لجدول نما بعد آخر ANALYZE، وعندها كان يعيد اختيار الدفعة لكل صف (ENG-093).
 */
export async function analyzeTable(db: Db, table: BatchTable): Promise<void> {
  await assertTestDatabase(db);
  await db.$executeRaw`ANALYZE ${Prisma.raw(table)}`;
}
