/**
 * يطلق باقات 2027 بعد استيراد أسعارها (القرار 186): يملأ الملخصات الفارغة، ويرتب، وينشر المسودات السبع، ويخفي
 * برنامج 42 يومًا، ويوحّد اسمين. لا يغيّر سعرًا، ولا يكتب فوق ما كتبه المالك. بلا `--apply` يطبع الخطة فقط.
 *
 *   DATABASE_URL=... pnpm --filter @masar/db plans:launch
 *   DATABASE_URL=... pnpm --filter @masar/db plans:launch --apply [--club <slug>] [--staff-email <email>]
 *
 * عرض أو كوبون قائم يغطي ما يُنشر يوقف `--apply` حتى يُراجع، أو يُضاف `--acknowledge-promotions`.
 */
import { PLANS_LAUNCH_REFUSED } from "../src/catalog-admin/plans-launch-apply";
import { PLANS_LAUNCH_2027 } from "../src/catalog-admin/plans-launch-data";
import { runPlansLaunch } from "../src/catalog-admin/plans-launch-run";
import { PROMOTIONS_NOT_ACKNOWLEDGED } from "../src/catalog-admin/price-import-promotions";
import { createDb } from "../src/client";

const REASONS: Readonly<Record<string, string>> = {
  [PLANS_LAUNCH_REFUSED]: "في الخطة موانع، وهي أسفل القائمة",
  [PROMOTIONS_NOT_ACKNOWLEDGED]:
    "عروض أو كوبونات قائمة تغطي ما سيُنشر. راجع السعر المحصَّل تحت كل باقة، ثم أضف --acknowledge-promotions",
  "price_import.club_ambiguous": "حدّد النادي بـ--club",
  "price_import.staff_ambiguous": "حدّد مالكًا نشطًا بـ--staff-email",
};
/** رفض له خطة تشرحه. */
const EXPLAINED: readonly string[] = [PLANS_LAUNCH_REFUSED, PROMOTIONS_NOT_ACKNOWLEDGED];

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
    const run = {
      apply: process.argv.includes("--apply"),
      acknowledgePromotions: process.argv.includes("--acknowledge-promotions"),
      clubSlug: option("--club"),
      staffEmail: option("--staff-email"),
      data: PLANS_LAUNCH_2027,
      clock: () => new Date(),
    };
    const report = await runPlansLaunch(db, run);
    if (report.ok) {
      const mode = report.value.applied ? "تم" : "خطة فقط (أضف --apply للتنفيذ)";
      process.stdout.write(`إطلاق باقات 2027 لنادي ${report.value.clubSlug}: ${mode}\n`);
      process.stdout.write(`${report.value.text.join("\n")}\n`);
      return;
    }
    const { reason } = report.error;
    process.exitCode = 1;
    process.stderr.write(`رُفض الإطلاق ولم يُكتب شيء: ${REASONS[reason] ?? reason}\n`);
    if (EXPLAINED.includes(reason)) {
      const plan = await runPlansLaunch(db, { ...run, apply: false });
      process.stderr.write(plan.ok ? `${plan.value.text.join("\n")}\n` : "");
    }
  } finally {
    await db.$disconnect();
  }
}

await main();
