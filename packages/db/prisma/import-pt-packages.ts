/**
 * ينشئ باقات التدريب الشخصي الأربع مسودات مخفية (القرار 187)، مرة واحدة لكل باقة. بلا `--apply` يطبع الخطة
 * ولا يكتب. إعادته بلا أثر، ولا يغيّر باقة عدّلها المالك أو أنشأها بيده. لا يعرض شيئًا للبيع.
 *
 *   DATABASE_URL=... pnpm --filter @masar/db pt:import
 *   DATABASE_URL=... pnpm --filter @masar/db pt:import --apply [--club <slug>] [--staff-email <email>]
 *
 * يُرفض `--apply` ما لم يكن `CHECKOUT_ENABLED=true` و`SERVICES_ENABLED=true` كما في الموقع، وترحيل الحصص المجانية مطبَّقًا.
 */
import { PT_PACKAGES_2027 } from "../src/catalog-admin/pt-import-data";
import { runPtImport } from "../src/catalog-admin/pt-import";
import { createDb } from "../src/client";

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const REFUSALS: Readonly<Record<string, string>> = {
  "pt_import.schema_not_ready": "القاعدة بلا ترحيل الحصص المجانية. انشر النسخة الجديدة أولًا.",
  "pt_import.services_closed":
    "الخدمات مغلقة (CHECKOUT_ENABLED و SERVICES_ENABLED). افتحها أولًا كما في docs/SERVICES_LAUNCH.md.",
};

async function main(): Promise<void> {
  const { DATABASE_URL: url, CHECKOUT_ENABLED, SERVICES_ENABLED } = process.env;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const servicesEnabled = CHECKOUT_ENABLED === "true" && SERVICES_ENABLED === "true";
  const db = createDb(url);
  try {
    const report = await runPtImport(db, {
      apply: process.argv.includes("--apply"),
      servicesEnabled,
      clubSlug: option("--club"),
      staffEmail: option("--staff-email"),
      data: PT_PACKAGES_2027,
      now: new Date(),
    });
    if (!report.ok) {
      const { reason } = report.error;
      process.stderr.write(`رُفض الاستيراد ولم يُكتب شيء: ${reason}\n${REFUSALS[reason] ?? ""}\n`);
      process.exitCode = 1;
      return;
    }
    const mode = report.value.applied ? "طُبّقت" : "خطة فقط (أضف --apply للكتابة)";
    process.stdout.write(
      `استيراد ${PT_PACKAGES_2027.key} لنادي ${report.value.clubSlug}: ${mode}\n${report.value.text.join("\n")}\n`,
    );
    if (!report.value.applied && !servicesEnabled) {
      process.stdout.write(`تنبيه: ${REFUSALS["pt_import.services_closed"] ?? ""}\n`);
    }
  } finally {
    await db.$disconnect();
  }
}

await main();
