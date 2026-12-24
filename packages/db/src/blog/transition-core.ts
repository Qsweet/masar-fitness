/** نواة انتقالات المقال: القفل ثم الحالة التالية من جدول المجال، وسطر التدقيق. داخلية للوحدة. */
import { DomainError, nextBlogStatus, type BlogTransition } from "@masar/domain";
import { abort, type Tx } from "../commerce/transaction";
import { nextUpdatedAt } from "../promotions-admin/write-promotion";
import { staffActor } from "../staff/audit";
import { writeBlogAudit } from "./audit";
import { lockArticle } from "./write";

export interface ArticleAction {
  readonly clubId: string;
  readonly staffId: string;
  readonly articleId: string;
  readonly now: Date;
}

export async function move(
  tx: Tx,
  input: ArticleAction,
  transition: BlogTransition,
  extra: { readonly publishedVersionId?: string | null } = {},
) {
  const row = await lockArticle(tx, input.clubId, input.articleId, null);
  const to =
    nextBlogStatus(row.status, transition) ??
    abort(new DomainError("conflict", "blog.transition_not_allowed"));
  const publishing = transition === "publish" || transition === "publish_unreviewed";
  await tx.blogArticle.update({
    where: { id: row.id },
    data: {
      status: to,
      updatedAt: nextUpdatedAt(row.updatedAt, input.now),
      ...(publishing
        ? {
            publishedVersionId: row.current.id,
            publishedAt: input.now,
            firstPublishedAt: row.firstPublishedAt ?? input.now,
          }
        : {}),
      ...(extra.publishedVersionId === undefined
        ? {}
        : { publishedVersionId: extra.publishedVersionId }),
    },
  });
  return { row, from: row.status, to };
}

export function audit(
  tx: Tx,
  input: ArticleAction,
  action: Parameters<typeof writeBlogAudit>[1]["action"],
) {
  return (from: string, to: string, data: Record<string, string | number | boolean> = {}) =>
    writeBlogAudit(tx, {
      clubId: input.clubId,
      entityType: "blog_article",
      entityId: input.articleId,
      action,
      fromState: from,
      toState: to,
      actor: staffActor(input.staffId),
      data,
      at: input.now,
    });
}
