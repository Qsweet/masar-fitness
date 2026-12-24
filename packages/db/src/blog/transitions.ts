/**
 * انتقالات المقال (القرار 122): الإرسال للمراجعة، ومراجعة المراجع المسمّى، والتحقق من مرجع، والنشر
 * ببوابته. كل انتقال يقفل المقال أولًا، فلا يسبقه حفظ ولا مراجعة متزامنة. الأرشفة والاستعادة وإعادة
 * المراجعة في `lifecycle.ts`.
 */
import {
  blogPublishBlockers,
  canPublishUnreviewed,
  DomainError,
  err,
  isValidReviewer,
  ok,
  reviewConflict,
  reviewIssues,
  type BlogPublishBlocker,
  type Result,
  type ReviewInput,
} from "@masar/domain";
import type { Db } from "../client";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { latestReview, reviewerOfStaff } from "./admin-read";
import { audit, move, type ArticleAction } from "./transition-core";
import { lockArticle } from "./write";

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
  if (person === null || !isValidReviewer(person)) {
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
    const conflict = reviewConflict({
      signerStaffId: input.staffId,
      versionCreatedBy: row.current.createdBy,
      reviewerPersonId: reviewer.id,
      versionAuthorId: row.current.authorId,
    });
    if (conflict !== null) {
      return err(new DomainError("forbidden", conflict));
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

export interface PublishOutcome {
  readonly slug: string;
  readonly firstTime: boolean;
  /** لغات النسخة المنشورة: IndexNow يُشعَر بصفحاتها وحدها */
  readonly locales: readonly string[];
}

/** النشر يثبّت النسخة التي فُحصت (`versionId`): إن تغيّرت بعد فتح الصفحة يُرفض (القرار 129). */
export function publishBlogArticle(
  db: Db,
  input: ArticleAction & { readonly versionId: string },
): Promise<Result<PublishOutcome, DomainError>> {
  return inTransaction(db, async (tx) => {
    const row = await lockArticle(tx, input.clubId, input.articleId, null);
    if (row.current.id !== input.versionId) {
      return err(new DomainError("conflict", "blog.publish.version_changed"));
    }
    const review = await latestReview(tx, row.id);
    const blockers = blogPublishBlockers({
      status: row.status,
      topic: row.current.topic,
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
    return ok({
      slug: row.slug,
      firstTime: row.firstPublishedAt === null,
      locales: row.current.locales,
    });
  });
}

/**
 * نشر مقال من دفعة الإطلاق بلا مراجعة بقرار المالك (القرار 153). الصلاحية يفحصها المستدعي؛ والتدقيق يسجّل أنه
 * بلا مراجعة. لا تُكتب مراجعة، فلا يُعرض اسم مراجع.
 */
export function publishUnreviewedArticle(
  db: Db,
  input: ArticleAction & { readonly versionId: string },
): Promise<Result<PublishOutcome, DomainError>> {
  return inTransaction(db, async (tx) => {
    const row = await lockArticle(tx, input.clubId, input.articleId, null);
    if (row.current.id !== input.versionId) {
      return err(new DomainError("conflict", "blog.publish.version_changed"));
    }
    const allowed = canPublishUnreviewed({
      status: row.status,
      versionOrigin: row.current.origin,
      firstPublishedAt: row.firstPublishedAt,
      reviewed: (await latestReview(tx, row.id)) !== null,
    });
    if (!allowed) {
      return err(new DomainError("conflict", "blog.publish.review_required"));
    }
    const { from, to } = await move(tx, input, "publish_unreviewed");
    await audit(tx, input, "blog_published")(from, to, { seq: row.current.seq, unreviewed: true });
    return ok({ slug: row.slug, firstTime: true, locales: row.current.locales });
  });
}
