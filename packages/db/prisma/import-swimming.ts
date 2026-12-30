/**
 * ينشئ باقة السباحة (14 حصة خلال شهر، 690) وسعر المشتركين 390 ويعرضهما (القرار 218)، مرة واحدة. بلا `--apply`
 * يطبع الخطة ولا يكتب. إعادته بلا أثر، ولا يغيّر باقة سباحة أنشأها المالك. البيع يفتح حين يوجد مدرب سباحة
 * بمواعيد مفتوحة (`coaches:import --category swimming`).
 *
 *   DATABASE_URL=... pnpm --filter @masar/db swimming:import --minutes 60 [--apply] [--club <slug>] [--staff-email <email>]
 */
import { runSwimmingImport, type SwimmingAction } from "../src/catalog-admin/swimming-import";
import { SWIMMING_2027 as DATA } from "../src/catalog-admin/swimming-import-data";
import { createDb } from "../src/client";

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const REFUSALS: Readonly<Record<string, string>> = {
  "swimming_import.services_closed":
    "الخدمات مغلقة (CHECKOUT_ENABLED و SERVICES_ENABLED). افتحها أولًا كما في docs/SERVICES_LAUNCH.md.",
  "service_offer.session_minutes_invalid": "مدة الحصة مطلوبة بالدقائق: --minutes 60.",
  "price_import.club_ambiguous": "حدّد النادي: --club <slug>.",
  "price_import.staff_ambiguous": "حدّد بريد مالك نشط في اللوحة: --staff-email <email>.",
};

const MINOR_PER_SAR = 100;
const sar = (minor: number): string => (minor / MINOR_PER_SAR).toFixed(2);

const ACTIONS: Readonly<Record<SwimmingAction, string>> = {
  create: `«${DATA.name.ar}»: ${String(DATA.sessions)} حصة، صالحة ${String(DATA.validityDays)} يومًا، بسعر ${sar(DATA.priceMinor)}، وللمشتركين ${sar(DATA.memberPriceMinor)}، معروضة.`,
  done: "استُوردت من قبل: لا تغيير. عدّلها من اللوحة.",
  blocked: "موقوف: في اللوحة باقة سباحة قائمة. لم تُمس ولم تُكرَّر.",
};

async function main(): Promise<void> {
  const { DATABASE_URL: url, CHECKOUT_ENABLED, SERVICES_ENABLED } = process.env;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const db = createDb(url);
  try {
    const report = await runSwimmingImport(db, {
      apply: process.argv.includes("--apply"),
      servicesEnabled: CHECKOUT_ENABLED === "true" && SERVICES_ENABLED === "true",
      clubSlug: option("--club"),
      staffEmail: option("--staff-email"),
      sessionMinutes: option("--minutes") ?? "",
      data: DATA,
      now: new Date(),
    });
    if (!report.ok) {
      const { reason } = report.error;
      process.stderr.write(`رُفض الأمر ولم يُكتب شيء: ${REFUSALS[reason] ?? reason}\n`);
      process.exitCode = 1;
      return;
    }
    const mode = report.value.applied ? "طُبّق" : "خطة فقط (أضف --apply للكتابة)";
    process.stdout.write(
      `السباحة لنادي ${report.value.clubSlug}: ${mode}\n${ACTIONS[report.value.action]}\n`,
    );
  } finally {
    await db.$disconnect();
  }
}

await main();
