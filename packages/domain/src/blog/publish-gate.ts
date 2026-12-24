import type { ReviewDecision } from "./review";
import { nextBlogStatus, type BlogStatus } from "./status";
import { isHealthTopic, type BlogTopic } from "./topics";

/**
 * بوابة النشر (القرار 122): لا مقال يُنشر بلا موافقة مراجع مسمّى نشط بموافقة موثّقة على نشر اسمه، على
 * النسخة نفسها التي ستُنشر، وبلا مرجع موثّق واحد على الأقل في الموضوعات الصحية. تعمل على الخادم داخل
 * معاملة النشر بعد قفل المقال، فلا تسبقها مراجعة ولا تعديل متزامن.
 */
export interface GateReviewer {
  readonly active: boolean;
  readonly consent: boolean;
  readonly canReview: boolean;
}

export interface GateReview {
  readonly versionId: string;
  readonly decision: ReviewDecision;
  readonly reviewer: GateReviewer;
}

export interface BlogPublishFacts {
  readonly status: BlogStatus;
  readonly topic: BlogTopic;
  readonly currentVersionId: string;
  /** آخر مراجعة للمقال، أو null */
  readonly latestReview: GateReview | null;
  /** مراجع النسخة الحالية: هل تحقق منها إنسان */
  readonly references: readonly { readonly verified: boolean }[];
}

export const BLOG_PUBLISH_BLOCKERS = [
  "not_approved",
  "no_review",
  "review_outdated",
  "review_not_approved",
  "reviewer_not_reviewer",
  "reviewer_inactive",
  "reviewer_no_consent",
  "no_verified_reference",
] as const;
export type BlogPublishBlocker = (typeof BLOG_PUBLISH_BLOCKERS)[number];

function reviewBlockers(facts: BlogPublishFacts): BlogPublishBlocker[] {
  const review = facts.latestReview;
  if (review === null) {
    return ["no_review"];
  }
  const blockers: BlogPublishBlocker[] = [];
  if (review.versionId !== facts.currentVersionId) {
    blockers.push("review_outdated");
  }
  if (review.decision !== "approved") {
    blockers.push("review_not_approved");
  }
  if (!review.reviewer.canReview) {
    blockers.push("reviewer_not_reviewer");
  }
  if (!review.reviewer.active) {
    blockers.push("reviewer_inactive");
  }
  if (!review.reviewer.consent) {
    blockers.push("reviewer_no_consent");
  }
  return blockers;
}

/** كل ما يمنع النشر الآن، بترتيب ثابت؛ القائمة الفارغة وحدها تسمح. */
export function blogPublishBlockers(facts: BlogPublishFacts): BlogPublishBlocker[] {
  const verified = facts.references.some((reference) => reference.verified);
  return [
    ...(facts.status === "approved" ? [] : (["not_approved"] as const)),
    ...reviewBlockers(facts),
    ...(isHealthTopic(facts.topic) && !verified ? (["no_verified_reference"] as const) : []),
  ];
}

export interface UnreviewedFacts {
  readonly status: BlogStatus;
  /** أصل نسخة العمل: `import` لمقالات الإطلاق التي أدخلها النشر */
  readonly versionOrigin: string;
  readonly firstPublishedAt: Date | null;
  /** هل سُجّلت أي مراجعة للمقال، ولو طلب تعديل */
  readonly reviewed: boolean;
}

/**
 * استثناء المالك لدفعة الإطلاق (القرار 153): نشر أول بلا مراجعة، لنسخة مستوردة كما هي، لم تُنشر من قبل ولم
 * يقل فيها مراجع شيئًا. نسخة محرَّرة أو مقال جديد أو مُستعاد يمر بالبوابة كاملة. الموقع يعرضه بلا مراجع.
 */
export function canPublishUnreviewed(facts: UnreviewedFacts): boolean {
  return (
    nextBlogStatus(facts.status, "publish_unreviewed") !== null &&
    facts.versionOrigin === "import" &&
    facts.firstPublishedAt === null &&
    !facts.reviewed
  );
}
