import { describe, expect, it } from "vitest";
import { BLOG_STATUSES, nextBlogStatus, statusAfterEdit } from "./status";

describe("دورة حياة المقال", () => {
  it("المسار الوحيد إلى النشر: مسودة ← مراجعة ← موافقة ← نشر", () => {
    expect(nextBlogStatus("draft", "submit")).toBe("in_review");
    expect(nextBlogStatus("in_review", "approve")).toBe("approved");
    expect(nextBlogStatus("approved", "publish")).toBe("published");
  });

  it("لا نشر من غير الموافَق عليه", () => {
    for (const status of BLOG_STATUSES.filter((value) => value !== "approved")) {
      expect(nextBlogStatus(status, "publish")).toBeNull();
    }
  });

  it("نشر المالك بلا مراجعة من المسودة أو قيد المراجعة وحدهما", () => {
    const allowed = BLOG_STATUSES.filter(
      (status) => nextBlogStatus(status, "publish_unreviewed") !== null,
    );
    expect(allowed).toEqual(["draft", "in_review"]);
  });

  it("طلب التعديل يعيد مسودةً، والأرشفة من كل حالة حية، والاستعادة إلى مسودة", () => {
    expect(nextBlogStatus("in_review", "request_changes")).toBe("draft");
    expect(nextBlogStatus("approved", "request_changes")).toBe("draft");
    expect(nextBlogStatus("draft", "request_changes")).toBeNull();
    expect(nextBlogStatus("published", "archive")).toBe("archived");
    expect(nextBlogStatus("archived", "archive")).toBeNull();
    expect(nextBlogStatus("archived", "restore")).toBe("draft");
    expect(nextBlogStatus("published", "restore")).toBeNull();
    expect(nextBlogStatus("published", "rereview")).toBe("in_review");
    expect(nextBlogStatus("approved", "rereview")).toBeNull();
  });

  it("التعديل يبطل المراجعة: كل حالة حية تعود مسودة، والمؤرشف لا يُعدَّل", () => {
    expect(statusAfterEdit("approved")).toBe("draft");
    expect(statusAfterEdit("published")).toBe("draft");
    expect(statusAfterEdit("in_review")).toBe("draft");
    expect(statusAfterEdit("archived")).toBeNull();
  });
});
