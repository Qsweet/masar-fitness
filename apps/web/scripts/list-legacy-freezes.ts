/**
 * حصر من جمّد اشتراك يلا ستارت بالكود القديم (القرار 138-4): `pnpm online:legacy-freezes` على الخادم
 * (docs/DEPLOYMENT.md). قراءة فقط، ويطبع رقم الطلب والمدة والتاريخ والحالة وحدها. يُشغَّل بشرط `react-server`
 * ليقبل وحدات الخادم خارج Next. رمز الخروج 1 إن بقي ملف لم يُقرأ، فالحصر حينها ناقص.
 */
import { getDb } from "@/server/db";
import { reportLegacyFreezes } from "@/server/online/legacy-freezes";

const EXIT_INCOMPLETE = 1;

function print(line: string): void {
  process.stdout.write(`${line}\n`);
}

const db = getDb();
try {
  const { scanned, rows, unreadable } = await reportLegacyFreezes(db);
  print(["order_reference", "requested_days", "requested_at", "status"].join("\t"));
  for (const row of rows) {
    print([row.reference, row.requestedDays, row.requestedAt, row.status].join("\t"));
  }
  print(`ملفات فُحصت: ${String(scanned)} · طلبات تجميد قديمة: ${String(rows.length)}`);
  if (unreadable.length > 0) {
    print(`ملفات لم تُقرأ (تحقق من ONLINE_DATA_KEY): ${unreadable.join(" ")}`);
    process.exitCode = EXIT_INCOMPLETE;
  }
} finally {
  await db.$disconnect();
}
