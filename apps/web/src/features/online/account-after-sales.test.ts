import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/online/after-sales-actions", () => ({ submitNpsFeedbackAction: vi.fn() }));
vi.mock("@/server/online/freeze-actions", () => ({
  closeLegacyFreezeAction: vi.fn(),
  resumeFreezeAction: vi.fn(),
  startFreezeAction: vi.fn(),
}));
vi.mock("@/components/account/member-referral-card", () => ({
  MemberReferralCard: () => null,
}));

const { AccountAfterSales } = await import("./account-after-sales");
const { freezeStaffText } = await import("./freeze-format");

type Props = Parameters<typeof AccountAfterSales>[0];
const STARTED = new Date("2026-12-01T09:00:00.000Z");
const after = (days: number) => new Date(STARTED.getTime() + days * 86_400_000);
const OPEN = { requestedDays: 7, startedAt: STARTED, endedAt: null };
const LEGACY = {
  days: 14,
  reasonAr: "سفر أو إجازة",
  requestedAtIso: "2026-11-01T00:00:00.000Z",
  status: "active",
} as const;

function render(freeze: Props["freeze"], now = after(1), legacyFreeze?: Props["legacyFreeze"]) {
  return renderToStaticMarkup(
    createElement(AccountAfterSales, {
      freeze,
      legacyFreeze,
      now,
      feedback: undefined,
      reference: "MSR-TEST",
    }),
  );
}

describe("بطاقة تجميد يلا ستارت (القرار 138)", () => {
  it("من لم يجمّد يرى القاعدة كاملة وخيارَي المدة وحدهما", () => {
    const html = render(null);
    expect(html).toContain("مرة واحدة فقط");
    expect(html).toContain("برنامجك يتوقف أثناء التجميد");
    expect(html).toContain("تنقضي فعلاً");
    expect(html).toContain(">7 أيام</option>");
    expect(html).toContain(">14 يوماً</option>");
    expect(html.match(/<select name="days"/gu)).toHaveLength(1);
    expect(html).not.toContain("يضيع عليك يوم");
  });

  it("المجمَّد يرى الاستئناف بلا نموذج تجميد", () => {
    const html = render(OPEN);
    expect(html).toContain("اشتراكك مجمّد مؤقتاً");
    expect(html).toContain("استئناف اشتراكي الآن");
    expect(html).not.toContain('name="days"');
  });

  it("من استعمله لا يُعرض عليه ثانية، ويرى ما أُضيف فعلًا", () => {
    const html = render({ ...OPEN, endedAt: after(3) });
    expect(html).toContain("استعملت تجميد هذا الاشتراك");
    expect(html).toContain("3 أيام");
    expect(html).not.toContain('name="days"');
  });

  it("المفتوح الذي انقضت مدته يُعرض منتهيًا بالمدة المطلوبة كلها", () => {
    expect(render(OPEN, after(9))).toContain("7 أيام");
    expect(render(OPEN, after(9))).not.toContain("استئناف اشتراكي الآن");
  });

  it("الطلب القديم لا يُعرض تجميدًا قائمًا ولا يحجب التجميد المتاح", () => {
    const html = render(null, after(1), LEGACY);
    expect(html).toContain("طلب تجميد سابق");
    expect(html).toContain("إغلاق الطلب السابق");
    expect(html).toContain('name="days"');
    expect(html).not.toContain("اشتراكك مجمّد مؤقتاً");
    const dismissed = { ...LEGACY, dismissedAtIso: "2026-12-02T00:00:00.000Z" };
    expect(render(null, after(1), dismissed)).not.toContain("طلب تجميد سابق");
    expect(render(null, after(1), { ...LEGACY, status: "resumed" })).not.toContain(
      "طلب تجميد سابق",
    );
  });
});

describe("سطر الموظفين", () => {
  it("يصف كل حالة", () => {
    expect(freezeStaffText(null, after(1))).toBe("—");
    expect(freezeStaffText(OPEN, after(1))).toContain("مجمّد حتى");
    expect(
      freezeStaffText({ ...OPEN, endedAt: new Date(after(3).getTime() + 5 * 3_600_000) }, after(9)),
    ).toContain("3 أيام و5 ساعات");
  });
});
