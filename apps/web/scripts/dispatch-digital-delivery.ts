/**
 * عامل تسليم يلا ستارت (القرار 148): دورة واحدة لكل تشغيل، بمؤقت `masar-digital-delivery`
 * (docs/OPERATIONS_JOBS.md): `pnpm --filter @masar/web digital:dispatch`. يُشغَّل بشرط `react-server` ليقبل
 * وحدات الخادم خارج Next، ويطبع الأعداد وحدها.
 */
import { getDb } from "@/server/db";
import { runDigitalDispatch } from "@/server/online/delivery";

const summary = await runDigitalDispatch().finally(() => getDb().$disconnect());
process.stdout.write(
  `${JSON.stringify({ event: "digital.dispatch", ...summary, time: new Date().toISOString() })}\n`,
);
