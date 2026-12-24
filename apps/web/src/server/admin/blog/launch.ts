import "server-only";
import { listAdminArticles, publishUnreviewedArticle } from "@masar/db";
import { canPublishUnreviewed } from "@masar/domain";
import { getDb } from "../../db";
import { scheduleIndexNow } from "../../indexnow/notify";
import { loadAdminArticle, type AdminArticle } from "./article-view";
import { contentProblems } from "./publish-check";

/** دفعة الإطلاق (القرار 152): المقالات المستوردة التي يجوز للمالك نشرها أول مرة بلا مراجعة، الأقدم أولًا. */
export async function launchCandidates(clubId: string): Promise<AdminArticle[]> {
  const rows = await listAdminArticles(getDb(), clubId, null);
  const waiting = rows.filter((row) => row.origin === "import" && !row.live);
  const articles = await Promise.all(waiting.map((row) => loadAdminArticle(clubId, row.id)));
  return articles
    .filter((article) => article !== null)
    .filter(({ record }) =>
      canPublishUnreviewed({
        status: record.status,
        versionOrigin: record.current.origin,
        firstPublishedAt: record.firstPublishedAt,
        reviewed: record.latestReview !== null,
      }),
    )
    .sort(
      (a, b) =>
        a.record.current.createdAt.getTime() - b.record.current.createdAt.getTime() ||
        a.record.slug.localeCompare(b.record.slug),
    );
}

/**
 * ينشر المحدد مقالًا مقالًا بفحص المحتوى نفسه. مقال يربط إلى آخر ينتظر نشره، فتُعاد الدورة ما دام شيء
 * يُنشر. يرجع عدد ما بقي بلا نشر.
 */
export async function publishLaunch(
  staff: { readonly id: string; readonly clubId: string },
  selected: ReadonlySet<string>,
): Promise<number> {
  let waiting = (await launchCandidates(staff.clubId)).filter(({ record }) =>
    selected.has(record.id),
  );
  for (;;) {
    const left: AdminArticle[] = [];
    for (const article of waiting) {
      if (!(await publishOne(staff, article))) {
        left.push(article);
      }
    }
    if (left.length === 0 || left.length === waiting.length) {
      return left.length;
    }
    waiting = left;
  }
}

async function publishOne(
  staff: { readonly id: string; readonly clubId: string },
  { record }: AdminArticle,
): Promise<boolean> {
  if ((await contentProblems(staff.clubId, record)).length > 0) {
    return false;
  }
  const published = await publishUnreviewedArticle(getDb(), {
    clubId: staff.clubId,
    staffId: staff.id,
    articleId: record.id,
    versionId: record.current.id,
    now: new Date(),
  });
  if (published.ok) {
    const { slug, locales } = published.value;
    scheduleIndexNow({ kind: "article", slug, locales });
  }
  return published.ok;
}
