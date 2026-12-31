import { INSTALLMENT_NOTICES } from "@masar/domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/public-origin", () => ({ clubOrigin: () => "https://club.example" }));
vi.mock("@/server/db", () => ({ getDb: vi.fn() }));

import { installmentNoticeText } from "./installment-notice";

const FACTS = {
  sequence: 2,
  count: 12,
  amountMinor: 10_000,
  graceDays: 3,
  freezeDays: 14,
  customerName: "سعد",
  publicToken: "tok",
} as const;

describe("installmentNoticeText", () => {
  it.each(INSTALLMENT_NOTICES.flatMap((kind) => [[kind, "ar"] as const, [kind, "en"] as const]))(
    "%s بلغة %s: الاسم ورقم القسط والرابط بلا خانة فارغة",
    (kind, locale) => {
      const text = installmentNoticeText({ ...FACTS, kind, locale });
      expect(text).toContain("سعد");
      expect(text).toContain("2");
      expect(text).toContain(`https://club.example/${locale}/checkout/orders/tok`);
      expect(text).not.toMatch(/[{}]/u);
    },
  );

  it("المهلة في كل تنبيه مهلته: السماح للاستحقاق، ومدة التجميد للمجمَّد", () => {
    expect(installmentNoticeText({ ...FACTS, kind: "due", locale: "ar" })).toContain("3 يوم");
    expect(installmentNoticeText({ ...FACTS, kind: "suspended", locale: "ar" })).toContain(
      "14 يوم",
    );
  });
});
