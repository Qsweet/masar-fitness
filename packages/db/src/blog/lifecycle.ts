/**
 * دورة المقال بعد النشر (القراران 122 و129): الأرشفة والاستعادة، وإعادة منشور إلى المراجعة حين لم يعد
 * مراجعه صالحًا. كل انتقال يقفل المقال أولًا.
 */
import { DomainError, err, isValidReviewer, ok } from "@masar/domain";
import type { Db } from "../client";
import { inTransaction, type Tx } from "../commerce/transaction";
import { latestReview } from "./admin-read";
import { audit, move, type ArticleAction } from "./transition-core";
import { lockArticle } from "./write";

/** لغات النسخة الظاهرة (لإشعار IndexNow بصفحاتها وحدها). */
async function publishedLocales(tx: Tx, versionId: string | null): Promise<string[]> {
  if (versionId === null) {
    return [];
  }
  const version = await tx.blogArticleVersion.findUnique({
    where: { id: versionId },
    select: { locales: true },
  });
  return version?.locales ?? [];
}

/** الأرشفة تخفي المقال من الموقع؛ الاستعادة تعيده مسودة بلا نسخة ظاهرة، فيمر بالبوابة من جديد. */
export function archiveBlogArticle(db: Db, input: ArticleAction) {
  return inTransaction(db, async (tx) => {
    const { from, to, row } = await move(tx, input, "archive");
    await audit(tx, input, "blog_archived")(from, to);
    const locales = await publishedLocales(tx, row.publishedVersionId);
    return ok({ slug: row.slug, wasLive: row.publishedVersionId !== null, locales });
  });
}

export function restoreBlogArticle(db: Db, input: ArticleAction) {
  return inTransaction(db, async (tx) => {
    const { from, to } = await move(tx, input, "restore", { publishedVersionId: null });
    await audit(tx, input, "blog_restored")(from, to);
    return ok(to);
  });
}

/**
 * منشور سُحبت موافقة مراجعه أو عُطِّل أو نُزعت صفته (فاختفى من الموقع): النسخة المنشورة نفسها تعود «قيد
 * المراجعة» ليراجعها مراجع صالح. يُرفض ما دام مراجعه صالحًا.
 */
export function requestRereview(db: Db, input: ArticleAction) {
  return inTransaction(db, async (tx) => {
    const row = await lockArticle(tx, input.clubId, input.articleId, null);
    const review = await latestReview(tx, row.id);
    if (review !== null && isValidReviewer(review.reviewer)) {
      return err(new DomainError("conflict", "blog.rereview_not_needed"));
    }
    const { from, to } = await move(tx, input, "rereview");
    await audit(tx, input, "blog_rereview_requested")(from, to, { seq: row.current.seq });
    return ok(to);
  });
}
