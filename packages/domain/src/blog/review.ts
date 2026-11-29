import type { FieldIssue } from "../field-input";

/**
 * مراجعة المقال (القرار 122): المراجع المسمّى يقرّ ببنود القائمة كلها قبل الموافقة، ويكتب سببًا حين يطلب
 * تعديلًا. القرار والملاحظات والبنود تُحفظ مع النسخة التي رآها.
 */
export const REVIEW_CHECKLIST = [
  "sources_verified",
  "claims_within_sources",
  "brand_voice",
] as const;
export type ReviewCheck = (typeof REVIEW_CHECKLIST)[number];

export const REVIEW_DECISIONS = ["approved", "changes_requested"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const REVIEW_NOTES_LIMIT = 2_000;

export interface ReviewInput {
  readonly decision: ReviewDecision;
  readonly checks: readonly ReviewCheck[];
  readonly notes: string;
}

export function isReviewDecision(value: unknown): value is ReviewDecision {
  return REVIEW_DECISIONS.some((decision) => decision === value);
}

export function isReviewCheck(value: unknown): value is ReviewCheck {
  return REVIEW_CHECKLIST.some((check) => check === value);
}

/** أخطاء المراجعة قبل حفظها: الموافقة بالبنود كلها، وطلب التعديل بملاحظة. */
export function reviewIssues(input: ReviewInput): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const notes = input.notes.trim();
  if (notes.length > REVIEW_NOTES_LIMIT) {
    issues.push({ field: "notes", reason: "blog.review.notes_too_long" });
  }
  if (input.decision === "approved") {
    const missing = REVIEW_CHECKLIST.filter((check) => !input.checks.includes(check));
    if (missing.length > 0) {
      issues.push({ field: "checks", reason: "blog.review.checklist_incomplete" });
    }
  } else if (notes === "") {
    issues.push({ field: "notes", reason: "blog.review.notes_required" });
  }
  return issues;
}
