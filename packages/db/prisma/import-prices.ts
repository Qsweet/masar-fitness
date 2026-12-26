/**
 * يستورد أسعار 2027 الأساسية إلى الكتالوج (القرار 174) بدوال إدارة الكتالوج نفسها، مرة واحدة لكل سطر.
 * بلا `--apply` يطبع الخطة ولا يكتب. مع `--apply` يكتب في معاملة واحدة بسجل تدقيق. إعادته بلا أثر، ولا
 * يستبدل سعرًا غيّره المالك في اللوحة بعد أول تشغيل، ولا يؤرشف ولا يمس طلبًا سابقًا. المنتجات الجديدة
 * مسودات ينشرها المالك.
 *
 *   DATABASE_URL=... pnpm --filter @masar/db prices:import
 *   DATABASE_URL=... pnpm --filter @masar/db prices:import --apply [--club <slug>] [--staff-email <email>]
 *
 * تطبع الخطة تحت كل سطر العروض والكوبونات السارية والمجدولة التي تغطيه والسعر المحصَّل معها. ما دام أحدها قائمًا
 * يُرفض `--apply` بلا كتابة حتى تُراجع العروض، أو يُضاف `--acknowledge-promotions` إقرارًا بتلك الأسعار.
 */
import { PRICES_2027 } from "../src/catalog-admin/price-import-data";
import { PROMOTIONS_NOT_ACKNOWLEDGED } from "../src/catalog-admin/price-import-promotions";
import { runPriceImport, type PriceImportRun } from "../src/catalog-admin/price-import-run";
import { createDb, type Db } from "../src/client";

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

/** بعد رفض العروض: الخطة نفسها بلا كتابة، ليُرى كل عرض والسعر المحصَّل معه. */
async function explainPromotions(db: Db, run: PriceImportRun): Promise<void> {
  const plan = await runPriceImport(db, { ...run, apply: false });
  if (plan.ok) {
    process.stderr.write(
      `عروض قائمة على ما سيُسعَّر. راجعها، أو أضف --acknowledge-promotions:\n${plan.value.text.join("\n")}\n`,
    );
  }
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const db = createDb(url);
  try {
    const run = {
      apply: process.argv.includes("--apply"),
      acknowledgePromotions: process.argv.includes("--acknowledge-promotions"),
      clubSlug: option("--club"),
      staffEmail: option("--staff-email"),
      data: PRICES_2027,
      now: new Date(),
    };
    const report = await runPriceImport(db, run);
    if (!report.ok) {
      process.stderr.write(`رُفض الاستيراد ولم يُكتب شيء: ${report.error.reason}\n`);
      process.exitCode = 1;
      if (report.error.reason === PROMOTIONS_NOT_ACKNOWLEDGED) {
        await explainPromotions(db, run);
      }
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
