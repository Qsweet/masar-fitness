/**
 * يستورد مقالات المدونة القديمة إلى نادي الموقع (أقدم نادٍ) مرة واحدة لكل مقال (القرار 124). يعمل في كل
 * إقلاع بعد الترحيلات (`deploy/start.sh`): لا يُمس ما حُرِّر أو رُوجع أو نُشر، ومسودة لم تُمس
 * تأخذ نص الحمولة إن تغيّر (القرار 153)، فالتشغيل المتكرر لا يغيّر شيئًا. بلا نادٍ
 * بعد (قاعدة جديدة قبل البذرة): لا شيء، والبذرة تستورد بنفسها.
 *
 *   DATABASE_URL=... pnpm --filter @masar/db blog:import
 */
import { createDb } from "../src/client";
import { importArticles } from "../src/blog/import";
import { oldestClubId } from "../src/content/read-release";

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const db = createDb(url);
  try {
    const clubId = await oldestClubId(db);
    if (clubId === null) {
      process.stdout.write(
        `${JSON.stringify({ event: "blog.import", created: 0, reason: "no_club" })}\n`,
      );
      return;
    }
    const outcome = await importArticles(db, clubId);
    const line = {
      event: "blog.import",
      created: outcome.created.length,
      refreshed: outcome.refreshed.length,
      skipped: outcome.skipped.length,
    };
    process.stdout.write(`${JSON.stringify(line)}\n`);
  } finally {
    await db.$disconnect();
  }
}

await main();
