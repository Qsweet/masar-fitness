import "server-only";
import type { AdminArticleRecord } from "@masar/db";
import { blogPublishBlockers, type BlogPublishBlocker } from "@masar/domain";
import { STATIC_PATHS } from "@/config/routes";
import type { Article } from "@/content/blog/types";
import { readinessProblems } from "@/content/blog/validate";
import { lintArticle } from "@/content/copy-lint";
import { previewArticle, publishedArticlesOf } from "./article-view";

/**
 * ما يمنع النشر الآن (القرار 122)، للعرض قبل الضغط وللتحقق عند النشر: بوابة المراجعة نفسها التي تفرضها
 * معاملة النشر، وفحص المحتوى (الشكل، والخلاصة، والمراجع، والروابط الداخلية، وقواعد الكتابة).
 */
export interface PublishCheck {
  readonly blockers: readonly BlogPublishBlocker[];
  /** مشكلات المحتوى بمواضعها (نص تقني للمحرر) */
  readonly content: readonly string[];
}

export function gateBlockers(record: AdminArticleRecord): BlogPublishBlocker[] {
  const review = record.latestReview;
  return blogPublishBlockers({
    status: record.status,
    topic: record.topic,
    currentVersionId: record.current.id,
    latestReview:
      review === null
        ? null
        : { versionId: review.versionId, decision: review.decision, reviewer: review.reviewer },
    references: record.current.references.map((item) => ({ verified: item.verifiedAt !== null })),
  });
}

export async function contentProblems(
  clubId: string,
  record: AdminArticleRecord,
): Promise<string[]> {
  const [article, published] = await Promise.all([
    previewArticle(clubId, record),
    publishedArticlesOf(clubId),
  ]);
  if (article === null) {
    return [`${record.slug}: the version does not match the article schema`];
  }
  return articleContentProblems(article, published);
}

/** فحص محتوى مقال قبل النشر، ولمسودة خط التوليد قبل حفظها (البوابة نفسها، القرار 130). */
export function articleContentProblems(article: Article, published: readonly Article[]): string[] {
  const others = published.filter((item) => item.slug !== article.slug);
  return [
    ...readinessProblems(article, others, { staticPaths: STATIC_PATHS }),
    ...lintArticle(article).map((issue) => `${issue.where}: ${issue.rule}`),
  ];
}

export async function publishCheck(
  clubId: string,
  record: AdminArticleRecord,
): Promise<PublishCheck> {
  return { blockers: gateBlockers(record), content: await contentProblems(clubId, record) };
}
