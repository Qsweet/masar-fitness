/**
 * انتقالات المقال (القرار 122): الإرسال للمراجعة، ومراجعة المراجع المسمّى، والتحقق من مرجع، والنشر
 * ببوابته، والأرشفة والاستعادة. كل انتقال يقفل المقال أولًا، فلا يسبقه حفظ ولا مراجعة متزامنة.
 */
import {
  blogPublishBlockers,
  DomainError,
  err,
  nextBlogStatus,
  ok,
  reviewIssues,
  type BlogPublishBlocker,
  type BlogTransition,
  type Result,
  type ReviewInput,
} from "@masar/domain";
import type { Db } from "../client";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { nextUpdatedAt } from "../promotions-admin/write-promotion";
import { staffActor } from "../staff/audit";
import { latestReview, reviewerOfStaff } from "./admin-read";
import { writeBlogAudit } from "./audit";
import { topicOf } from "./columns";
import { lockArticle } from "./write";

interface ArticleAction {
  readonly clubId: string;
  readonly staffId: string;
  readonly articleId: string;
  readonly now: Date;
}

async function move(
  tx: Tx,
  input: ArticleAction,
  transition: BlogTransition,
  extra: { readonly publishedVersionId?: string | null } = {},
) {
  const row = await lockArticle(tx, input.clubId, input.articleId, null);
  const to =
    nextBlogStatus(row.status, transition) ??
    abort(new DomainError("conflict", "blog.transition_not_allowed"));
  const publishing = transition === "publish";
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

function audit(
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

export function submitForReview(db: Db, input: ArticleAction & { readonly lockToken: string }) {
  return inTransaction(db, async (tx) => {
    await lockArticle(tx, input.clubId, input.articleId, input.lockToken);
    const { from, to, row } = await move(tx, input, "submit");
    await audit(tx, input, "blog_submitted")(from, to, { seq: row.current.seq });
    return ok(to);
  });
}

/** المراجع المسمّى المربوط بحساب الموظف: نشط، موافق، بصفة مراجع؛ وإلا يُرفض. */
async function signingReviewer(tx: Tx, clubId: string, staffId: string) {
  const person = await reviewerOfStaff(tx, clubId, staffId);
  if (person === null || !person.canReview || !person.active || !person.consent) {
    abort(new DomainError("forbidden", "blog.review.not_a_reviewer"));
  }
  return person;
}

export interface RecordReviewInput extends ArticleAction, ReviewInput {
  /** النسخة التي رآها المراجع: إن تغيّرت بعد فتح الصفحة تُرفض المراجعة */
  readonly versionId: string;
}

export function recordReview(db: Db, input: RecordReviewInput) {
  return inTransaction(db, async (tx) => {
    const issues = reviewIssues(input);
    const first = issues[0];
    if (first !== undefined) {
      return err(new DomainError("validation", first.reason, { field: first.field }));
    }
    const reviewer = await signingReviewer(tx, input.clubId, input.staffId);
    const row = await lockArticle(tx, input.clubId, input.articleId, null);
    if (row.current.id !== input.versionId) {
      return err(new DomainError("conflict", "blog.review.version_changed"));
    }
    const transition = input.decision === "approved" ? "approve" : "request_changes";
    const { from, to } = await move(tx, input, transition);
    await tx.articleReview.create({
      data: {
        clubId: input.clubId,
        articleId: row.id,
        versionId: row.current.id,
        reviewerId: reviewer.id,
        staffUserId: input.staffId,
        decision: input.decision,
        checks: [...input.checks],
        notes: input.notes.trim(),
        createdAt: input.now,
      },
    });
    await audit(tx, input, "blog_reviewed")(from, to, { decision: input.decision });
    return ok(to);
  });
}

/** «فتحتُ الرابط وتحققت»: يسجّله المراجع المسمّى مرة لكل مرجع في نسخة العمل. */
export function verifyReference(db: Db, input: ArticleAction & { readonly referenceId: string }) {
  return inTransaction(db, async (tx) => {
    await signingReviewer(tx, input.clubId, input.staffId);
    const row = await lockArticle(tx, input.clubId, input.articleId, null);
    const reference = row.current.references.find((item) => item.id === input.referenceId);
    if (reference === undefined) {
      return err(new DomainError("not_found", "blog.reference_not_found"));
    }
    if (reference.verifiedAt !== null) {
      return err(new DomainError("conflict", "blog.reference_already_verified"));
    }
    await tx.blogReference.update({
      where: { id: reference.id },
      data: { verifiedAt: input.now, verifiedBy: input.staffId },
    });
    await audit(tx, input, "blog_reference_verified")(row.status, row.status, {
      position: reference.position,
    });
    return ok(reference.id);
  });
}

/** رفض النشر بأسبابه كلها، لتعرضها اللوحة. */
export class BlogPublishRefused extends DomainError {
  constructor(readonly blockers: readonly BlogPublishBlocker[]) {
    super("conflict", "blog.publish.blocked");
    this.name = "BlogPublishRefused";
  }
}

export function publishBlogArticle(
  db: Db,
  input: ArticleAction,
): Promise<Result<{ readonly slug: string; readonly firstTime: boolean }, DomainError>> {
  return inTransaction(db, async (tx) => {
    const row = await lockArticle(tx, input.clubId, input.articleId, null);
    const review = await latestReview(tx, row.id);
    const blockers = blogPublishBlockers({
      status: row.status,
      topic: topicOf(row.topic),
      currentVersionId: row.current.id,
      latestReview:
        review === null
          ? null
          : { versionId: review.versionId, decision: review.decision, reviewer: review.reviewer },
      references: row.current.references.map((item) => ({ verified: item.verifiedAt !== null })),
    });
    if (blockers.length > 0) {
      return err(new BlogPublishRefused(blockers));
    }
    const { from, to } = await move(tx, input, "publish");
    await audit(tx, input, "blog_published")(from, to, { seq: row.current.seq });
    return ok({ slug: row.slug, firstTime: row.firstPublishedAt === null });
  });
}

/** الأرشفة تخفي المقال من الموقع؛ الاستعادة تعيده مسودة بلا نسخة ظاهرة، فيمر بالبوابة من جديد. */
export function archiveBlogArticle(db: Db, input: ArticleAction) {
  return inTransaction(db, async (tx) => {
    const { from, to, row } = await move(tx, input, "archive");
    await audit(tx, input, "blog_archived")(from, to);
    return ok({ slug: row.slug, wasLive: row.publishedVersionId !== null });
  });
}

export function restoreBlogArticle(db: Db, input: ArticleAction) {
  return inTransaction(db, async (tx) => {
    const { from, to } = await move(tx, input, "restore", { publishedVersionId: null });
    await audit(tx, input, "blog_restored")(from, to);
    return ok(to);
  });
}
