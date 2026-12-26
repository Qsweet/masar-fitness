/**
 * عامل البريد: تسليم يلا ستارت (القرار 148) ورسائل إلغاء مواعيد الخدمات (القرار 182)، بمستقبِل البريد نفسه. دورة واحدة لكل تشغيل، بمؤقت `masar-digital-delivery`
 * (docs/OPERATIONS_JOBS.md): `pnpm --filter @masar/web digital:dispatch`. يُشغَّل بشرط `react-server` ليقبل
 * وحدات الخادم خارج Next، ويطبع الأعداد وحدها.
 */
import { getDb } from "@/server/db";
import { runDigitalDispatch } from "@/server/online/delivery";
import { runCancellationDispatch } from "@/server/services/cancellation-mail";

/** كل طابور وحده: عطل أحدهما لا يوقف الآخر، والعملية تفشل في النهاية فيظهر العطل في سجل الوحدة. */
const results = await Promise.allSettled([
  runDigitalDispatch().then((summary) => ({ event: "digital.dispatch", ...summary })),
  runCancellationDispatch().then((summary) => ({ event: "cancellation.dispatch", ...summary })),
]).finally(() => getDb().$disconnect());
for (const result of results) {
  if (result.status === "fulfilled") {
    process.stdout.write(
      `${JSON.stringify({ ...result.value, time: new Date().toISOString() })}\n`,
    );
  }
}
const failed = results.find((result) => result.status === "rejected");
if (failed !== undefined) {
  throw failed.reason;
}
