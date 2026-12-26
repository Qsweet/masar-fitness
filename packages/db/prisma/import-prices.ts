/**
 * يستورد أسعار 2027 الأساسية إلى الكتالوج (القرار 174) بدوال إدارة الكتالوج نفسها، مرة واحدة لكل سطر.
 * بلا `--apply` يطبع الخطة ولا يكتب. مع `--apply` يكتب في معاملة واحدة بسجل تدقيق. إعادته بلا أثر، ولا
 * يستبدل سعرًا غيّره المالك في اللوحة بعد أول تشغيل، ولا يؤرشف ولا يمس طلبًا سابقًا. المنتجات الجديدة
 * مسودات ينشرها المالك.
 *
 *   DATABASE_URL=... pnpm --filter @masar/db prices:import
 *   DATABASE_URL=... pnpm --filter @masar/db prices:import --apply [--club <slug>] [--staff-email <email>]
 */
import { PRICES_2027 } from "../src/catalog-admin/price-import-data";
import { runPriceImport } from "../src/catalog-admin/price-import-run";
import { createDb } from "../src/client";

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const db = createDb(url);
  try {
    const report = await runPriceImport(db, {
      apply: process.argv.includes("--apply"),
      clubSlug: option("--club"),
      staffEmail: option("--staff-email"),
      data: PRICES_2027,
      now: new Date(),
    });
    if (!report.ok) {
      process.stderr.write(`رُفض الاستيراد ولم يُكتب شيء: ${report.error.reason}\n`);
      process.exitCode = 1;
      return;
    }
    const mode = report.value.applied ? "طُبّقت" : "خطة فقط (أضف --apply للكتابة)";
    process.stdout.write(`استيراد ${PRICES_2027.key} لنادي ${report.value.clubSlug}: ${mode}\n`);
    process.stdout.write(`${report.value.text.join("\n")}\n`);
  } finally {
    await db.$disconnect();
  }
}

await main();
