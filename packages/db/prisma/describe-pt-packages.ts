/**
 * يكتب أوصاف باقات التدريب الشخصي الأربع حيث الوصف فارغ. بلا `--apply` يطبع الخطة ولا يكتب، وإعادته بلا أثر.
 *
 *   DATABASE_URL=... pnpm --filter @masar/db pt:describe [--apply --staff-email <email>] [--club <slug>]
 */
import { runPtDescribe, type PtDescribeAction } from "../src/catalog-admin/pt-descriptions";
import { createDb } from "../src/client";

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const ACTIONS: Readonly<Record<PtDescribeAction, string>> = {
  write: "يُكتب وصفها",
  kept: "لا تغيير: لها وصف، أو مؤرشفة",
  missing: "غير موجودة: لم يُدخلها pt:import",
};

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const db = createDb(url);
  try {
    const report = await runPtDescribe(db, {
      apply: process.argv.includes("--apply"),
      clubSlug: option("--club"),
      staffEmail: option("--staff-email"),
      now: new Date(),
    });
    if (!report.ok) {
      process.stderr.write(`رُفض الأمر ولم يُكتب شيء: ${report.error.reason}\n`);
      process.exitCode = 1;
      return;
    }
    const { applied, lines } = report.value;
    const mode = applied ? "طُبّقت" : "خطة فقط (أضف --apply للكتابة)";
    const text = lines.map(({ name, action }) => `«${name}»: ${ACTIONS[action]}`);
    process.stdout.write(`أوصاف باقات التدريب الشخصي: ${mode}\n${text.join("\n")}\n`);
  } finally {
    await db.$disconnect();
  }
}

await main();
