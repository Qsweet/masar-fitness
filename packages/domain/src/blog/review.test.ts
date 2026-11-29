import { describe, expect, it } from "vitest";
import { REVIEW_CHECKLIST, REVIEW_NOTES_LIMIT, reviewIssues } from "./review";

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
