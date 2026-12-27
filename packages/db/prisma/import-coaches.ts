/**
 * يُدخل المدربين بساعاتهم ومواعيدهم التلقائية (القرار 189): حصة 60 دقيقة بعميل واحد. بلا `--apply` يطبع الخطة ولا
 * يكتب. إعادته بلا أثر، ولا يغيّر مدربًا عدّله المالك أو أنشأه في اللوحة. الأسماء من سطر الأوامر، لا من المستودع.
 *
 *   DATABASE_URL=... pnpm --filter @masar/db coaches:import --category personal-training --days-off fri \
 *     --coach "الاسم بالعربية|English name|08:00-17:00" --coach "..." [--apply --staff-email <email>] [--club <slug>]
 *
 * يُرفض `--apply` ما لم يكن `CHECKOUT_ENABLED=true` و`SERVICES_ENABLED=true` كما في الموقع.
 */
import { createDb } from "../src/client";
import {
  IMPORT_DAYS_AHEAD,
  IMPORT_SEATS,
  IMPORT_SESSION_MINUTES,
  parseCoachArgs,
  type CoachImportArgs,
} from "../src/services/coach-import-args";
import {
  runCoachImport,
  type CoachImportReport,
  type PlannedCoach,
} from "../src/services/coach-import";

const VALUED = ["--coach", "--category", "--days-off", "--club", "--staff-email"];

/** قيم الخيار بترتيبها؛ والخيار المجهول أو الناقص يوقف الأمر بدل أن يُهمل. */
function readOptions(argv: readonly string[]) {
  const values = new Map<string, string[]>();
  const errors: string[] = [];
  let apply = false;
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index] ?? "";
    const value = argv[index + 1];
    if (name === "--apply") {
      apply = true;
    } else if (name === "--") {
      continue;
    } else if (!VALUED.includes(name)) {
      errors.push(`خيار غير معروف: ${name}. الأسماء والأوقات تُكتب بين علامتي تنصيص.`);
    } else if (value === undefined || value.startsWith("--")) {
      errors.push(`${name} بلا قيمة.`);
    } else {
      values.set(name, [...(values.get(name) ?? []), value]);
      index += 1;
    }
  }
  const one = (name: string): string | undefined => values.get(name)?.at(-1);
  return { apply, errors, one, coaches: values.get("--coach") ?? [] };
}

const REFUSALS: Readonly<Record<string, string>> = {
  "coach_import.schema_not_ready":
    "القاعدة بلا ترحيل المواعيد التلقائية. انشر النسخة الجديدة أولًا.",
  "coach_import.services_closed":
    "الخدمات مغلقة (CHECKOUT_ENABLED و SERVICES_ENABLED). افتحها أولًا كما في docs/SERVICES_LAUNCH.md.",
  "coach_import.hours_unreadable":
    "ساعات النادي المنشورة لا تُقرأ. افتح «الأوقات» في إعدادات الموقع واحفظها وانشرها، ثم أعد الأمر.",
  "price_import.club_ambiguous": "حدّد النادي: --club <slug>.",
  "price_import.staff_ambiguous": "حدّد بريد مالك نشط في اللوحة: --staff-email <email>.",
};

function coachText({ action, line, weekly }: PlannedCoach): string {
  const label = `«${line.name.ar}» (${line.name.en})`;
  if (action === "done") {
    return `${label}: أُدخل من قبل، لا تغيير. عدّله من اللوحة.`;
  }
  if (action === "blocked") {
    return `${label}: موقوف، في اللوحة مدرب بهذا الاسم. لم يُمس ولم يُكرَّر.`;
  }
  const base = `${label}: ${line.shift}، ${String(line.windows.length)} أيام عمل، ${String(weekly)} موعدًا في الأسبوع`;
  return weekly === 0 ? `${base}. تنبيه: دوامه كله خارج ساعات الخدمة أو النادي.` : base;
}

function reportText(report: CoachImportReport): string {
  const fresh = report.coaches.filter((coach) => coach.action === "create");
  const total = fresh.reduce((sum, coach) => sum + coach.weekly, 0);
  return [
    `إدخال المدربين لنادي ${report.clubSlug}: ${report.applied ? "طُبّق" : "خطة فقط (أضف --apply للكتابة)"}`,
    `الحصة ${String(IMPORT_SESSION_MINUTES)} دقيقة، عميل واحد (${String(IMPORT_SEATS)})، والمواعيد مفتوحة ${String(IMPORT_DAYS_AHEAD)} يومًا إلى الأمام وتتجدد وحدها.`,
    ...report.coaches.map(coachText),
    `الجدد: ${String(fresh.length)}، ومواعيدهم في الأسبوع: ${String(total)}.`,
    ...(report.applied ? [`المواعيد التي فُتحت الآن: ${String(report.slots)}.`] : []),
    "",
  ].join("\n");
}

function refuse(lines: readonly string[]): void {
  process.stderr.write(`رُفض الأمر ولم يُكتب شيء:\n${lines.join("\n")}\n`);
  process.exitCode = 1;
}

type Options = ReturnType<typeof readOptions>;

async function run(url: string, options: Options, args: CoachImportArgs): Promise<void> {
  const { CHECKOUT_ENABLED, SERVICES_ENABLED } = process.env;
  const servicesEnabled = CHECKOUT_ENABLED === "true" && SERVICES_ENABLED === "true";
  const db = createDb(url);
  try {
    const report = await runCoachImport(db, {
      apply: options.apply,
      servicesEnabled,
      clubSlug: options.one("--club"),
      staffEmail: options.one("--staff-email"),
      args,
      now: new Date(),
    });
    if (!report.ok) {
      const { reason } = report.error;
      refuse([REFUSALS[reason] ?? reason]);
      return;
    }
    process.stdout.write(reportText(report.value));
    if (!options.apply && !servicesEnabled) {
      process.stdout.write(`تنبيه: ${REFUSALS["coach_import.services_closed"] ?? ""}\n`);
    }
  } finally {
    await db.$disconnect();
  }
}

async function main(): Promise<void> {
  const options = readOptions(process.argv.slice(2));
  const args = parseCoachArgs({
    coaches: options.coaches,
    category: options.one("--category"),
    daysOff: options.one("--days-off"),
  });
  if (options.errors.length > 0 || !args.ok) {
    refuse([...options.errors, ...(args.ok ? [] : args.errors)]);
    return;
  }
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  await run(url, options, args.value);
}

await main();
