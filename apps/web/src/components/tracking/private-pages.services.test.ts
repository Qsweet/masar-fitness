import { describe, expect, it } from "vitest";
import { isHealthPage, isSensitiveUserPath } from "@/config/sensitive-paths";
import { isPrivatePage } from "./private-pages";

const ORIGIN = "https://example.com";

/** شراء التأهيل وصفحته: عنوانهما وحده يدل على حالة صحية (القرار 181). */
describe("خصوصية التأهيل عن منصات الإعلان", () => {
  it("شراء باقات التأهيل حساس دائمًا، والسباحة والتدريب الشخصي لا", () => {
    for (const path of ["/checkout/rehab-8", "/en/checkout/rehab-8"]) {
      expect(isSensitiveUserPath(path)).toBe(true);
      expect(isPrivatePage(`${ORIGIN}${path}?added=x`)).toBe(true);
    }
    for (const slug of ["swimming-6", "personal-training-12", "six-months"]) {
      expect(isSensitiveUserPath(`/checkout/${slug}`)).toBe(false);
    }
  });

  it("صفحة التأهيل بلا وسوم حين تُباع باقاته، وكما كانت قبل ذلك", () => {
    for (const path of ["/programs/rehab", "/en/programs/rehab/"]) {
      expect(isHealthPage(path)).toBe(true);
      expect(isPrivatePage(`${ORIGIN}${path}`, true)).toBe(true);
      expect(isPrivatePage(`${ORIGIN}${path}`, false)).toBe(false);
    }
    expect(isPrivatePage(`${ORIGIN}/programs/adult-swimming`, true)).toBe(false);
  });
});
