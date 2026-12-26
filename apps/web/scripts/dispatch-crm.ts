/**
 * إرسال طلبات الزوار ومبيعات النادي إلى نظام علاقات العملاء (docs/CRM_LINK.md): دورة واحدة لكل تشغيل، بمؤقت
 * `masar-crm-dispatch`. يطبع الأعداد وحدها. `--retry-review` يعيد ما ذهب إلى المراجعة بعد إصلاح سببه.
 */
import { requeueCrmReview } from "@masar/db";
import { crmTarget, runCrmDispatch } from "@/server/crm/dispatch";
import { getDb } from "@/server/db";

async function run(): Promise<object> {
  const target = crmTarget(process.env);
  if (target === null) {
    return { configured: false };
  }
  const db = getDb();
  try {
    const requeued = process.argv.includes("--retry-review")
      ? await requeueCrmReview(db, new Date())
      : 0;
    return { configured: true, requeued, ...(await runCrmDispatch({ db, target })) };
  } finally {
    await db.$disconnect();
  }
}

const summary = await run();
process.stdout.write(
  `${JSON.stringify({ event: "crm.dispatch", ...summary, time: new Date().toISOString() })}\n`,
);
