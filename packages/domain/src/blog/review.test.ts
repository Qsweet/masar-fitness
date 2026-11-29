import { describe, expect, it } from "vitest";
import {
  isValidReviewer,
  REVIEW_CHECKLIST,
  REVIEW_NOTES_LIMIT,
  reviewConflict,
  reviewIssues,
} from "./review";

describe("قرار المراجعة", () => {
  it("الموافقة تلزمها بنود القائمة كلها", () => {
    expect(reviewIssues({ decision: "approved", checks: REVIEW_CHECKLIST, notes: "" })).toEqual([]);
    expect(
      reviewIssues({
        decision: "approved",
        checks: ["sources_verified", "brand_voice"],
        notes: "",
      }),
    ).toEqual([{ field: "checks", reason: "blog.review.checklist_incomplete" }]);
  });

  it("طلب التعديل يلزمه سبب مكتوب، ولا يلزمه بنود", () => {
    expect(reviewIssues({ decision: "changes_requested", checks: [], notes: "  " })).toEqual([
      { field: "notes", reason: "blog.review.notes_required" },
    ]);
    expect(
      reviewIssues({ decision: "changes_requested", checks: [], notes: "صحح المرجع 2" }),
    ).toEqual([]);
  });

  it("الملاحظات بحد أعلى", () => {
    const notes = "ن".repeat(REVIEW_NOTES_LIMIT + 1);
    expect(reviewIssues({ decision: "changes_requested", checks: [], notes })).toEqual([
      { field: "notes", reason: "blog.review.notes_too_long" },
    ]);
  });
});

describe("فصل المهام", () => {
  const base = {
    signerStaffId: "s1",
    versionCreatedBy: "s2",
    reviewerPersonId: "p1",
    versionAuthorId: null,
  };

  it("لا يراجع أحد نسخة أنشأها، ولا مراجع مقالًا هو مؤلفه", () => {
    expect(reviewConflict(base)).toBeNull();
    expect(reviewConflict({ ...base, versionCreatedBy: "s1" })).toBe("blog.review.own_version");
    expect(reviewConflict({ ...base, versionAuthorId: "p1" })).toBe("blog.review.own_article");
    expect(reviewConflict({ ...base, versionCreatedBy: null, versionAuthorId: "p2" })).toBeNull();
  });

  it("المراجع الصالح بصفته ونشاطه وموافقته معًا", () => {
    expect(isValidReviewer({ canReview: true, active: true, consent: true })).toBe(true);
    expect(isValidReviewer({ canReview: false, active: true, consent: true })).toBe(false);
  });
});
