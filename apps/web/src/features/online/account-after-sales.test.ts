import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/online/after-sales-actions", () => ({
  submitNpsFeedbackAction: vi.fn(),
  toggleSubscriptionFreezeAction: vi.fn(),
}));
vi.mock("@/components/account/member-referral-card", () => ({
  MemberReferralCard: () => null,
}));

const { AccountAfterSales } = await import("./account-after-sales");

function render(freeze: Parameters<typeof AccountAfterSales>[0]["freeze"]): string {
  return renderToStaticMarkup(
    createElement(AccountAfterSales, { freeze, feedback: undefined, reference: "MSR-TEST" }),
  );
}

// القرار 138: لا تجميد جديد حتى يُبنى التجميد الذي يمدّد الاشتراك فعلًا.
describe("بطاقة تجميد يلا ستارت", () => {
  it("لا نموذج تجميد ولا وعد لمن لم يجمّد", () => {
    const html = render(undefined);
    expect(html).not.toContain('value="freeze"');
    expect(html).not.toContain("يضيع عليك يوم");
    expect(html).not.toContain("تجميد");
  });

  it("من استأنف لا يرى البطاقة", () => {
    const html = render({
      days: 7,
      reasonAr: "سفر أو إجازة",
      requestedAtIso: "2026-12-01T00:00:00.000Z",
      status: "resumed",
    });
    expect(html).not.toContain("مجمّد");
  });

  it("من جمّد سابقًا يرى حالته وزر الاستئناف وحده", () => {
    const html = render({
      days: 14,
      reasonAr: "سفر أو إجازة",
      requestedAtIso: "2026-12-01T00:00:00.000Z",
      status: "active",
    });
    expect(html).toContain("اشتراكك مجمّد مؤقتاً");
    expect(html).toContain('value="resume"');
    expect(html).not.toContain('value="freeze"');
  });
});
