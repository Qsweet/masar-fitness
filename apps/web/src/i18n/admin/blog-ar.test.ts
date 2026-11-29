import { describe, expect, it } from "vitest";
import { blogAr } from "./blog-ar";

/** صفحة «الحالة والنشر»: لكل قسم وصفه، لا الجملة نفسها في الرأس والقسمين (المراجعة، البند 10). */
describe("نصوص الحالة والنشر", () => {
  it("وصف الصفحة ووصف الموانع ووصف الأفعال مختلفة", () => {
    const { lead, blockersLead, actionsLead } = blogAr.status;
    expect(new Set([lead, blockersLead, actionsLead]).size).toBe(3);
  });
});
