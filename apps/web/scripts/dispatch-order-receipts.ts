/**
 * مرسِل إيصالات الدفع (القرار 148): دورة واحدة لكل تشغيل، بمؤقت `masar-order-receipts` (docs/OPERATIONS_JOBS.md):
 * `pnpm --filter @masar/web receipts:dispatch`. يُشغَّل بشرط `react-server` ليقبل وحدات الخادم خارج Next، ويطبع
 * الأعداد وحدها.
 */
import { getDb } from "@/server/db";
import { runReceiptDispatch } from "@/server/messaging/order-receipt";

const summary = await runReceiptDispatch().finally(() => getDb().$disconnect());
process.stdout.write(
  `${JSON.stringify({ event: "receipts.dispatch", ...summary, time: new Date().toISOString() })}\n`,
);
