/**
 * دورة التقسيط (القرار 220): تقدّم الخطط (استحقاق، تجميد، فقدان) ثم ترسل تنبيهاتها. دورة واحدة لكل تشغيل، بمؤقت
 * `masar-installments`: `pnpm --filter @masar/web installments:run`. عديمة الأثر عند التكرار، وتطبع الأعداد وحدها.
 */
import { getDb } from "@/server/db";
import { runInstallments } from "@/server/messaging/installment-notice";

const summary = await runInstallments(new Date()).finally(() => getDb().$disconnect());
process.stdout.write(
  `${JSON.stringify({ event: "installments.run", ...summary, time: new Date().toISOString() })}\n`,
);
if (summary.plans.failed > 0) {
  process.exitCode = 1;
}
