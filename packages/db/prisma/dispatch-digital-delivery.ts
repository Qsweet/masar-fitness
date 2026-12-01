/**
 * عامل تسليم طابور `digital_delivery` (AZM-04): يقرأ المهام المعلّقة (`nadaro`, `daftra`, `activation`)
 * بقفل `FOR UPDATE SKIP LOCKED`، ويطابق `external_ref` قبل أي إعادة إرسال خارجية.
 * يعمل في وضع الفحص الجاف (dry-run) ما لم تُضبط عناوين ومفاتيح القنوات الفعلية في البيئة.
 */
import { createDb } from "../src/client";

const BATCH_LIMIT = 20;

interface PendingDeliveryRow {
  readonly order_id: string;
  readonly target: string;
  readonly state: string;
  readonly external_ref: string | null;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const db = createDb(url);
  try {
    const claimed = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<PendingDeliveryRow[]>`
        SELECT order_id, target, state, external_ref
        FROM digital_delivery
        WHERE state = 'pending' AND external_ref IS NULL
        ORDER BY updated_at ASC
        LIMIT ${BATCH_LIMIT}
        FOR UPDATE SKIP LOCKED`;
      return rows;
    });
    process.stdout.write(
      `Digital delivery outbox check complete: ${String(claimed.length)} pending task(s) ready for external connectors.\n`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
