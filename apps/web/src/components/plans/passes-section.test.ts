import { money, type MembershipPass } from "@masar/domain";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import { defaultDictionary } from "@/i18n/dictionaries";
import { toPassViews } from "./pass-view";
import { PassesSection } from "./passes-section";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/cart/actions", () => ({ addToCart: vi.fn() }));

const DAY: MembershipPass = {
  slug: "day-pass",
  name: { ar: "يوم واحد", en: "1 day" },
  summary: { ar: "دخول يشمل المسبح.", en: "Includes the pool." },
  price: money(11_500),
  paidDays: 1,
  startRule: "on_payment",
  benefits: [{ ar: "المسبح", en: "Pool" }],
};
const WEEK: MembershipPass = { ...DAY, slug: "week-pass", paidDays: 7, price: money(22_700) };

function render(passes: MembershipPass[], checkoutEnabled = true): string {
  return renderToStaticMarkup(
    createElement(PassesSection, {
      passes: toPassViews(passes, { locale: "ar", checkoutEnabled, contact: CONTACT_DEFAULT }),
      dictionary: defaultDictionary("ar"),
    }),
  );
}

const count = (html: string, text: string) => html.split(text).length - 1;

describe("قسم التذاكر", () => {
  it("بلا تذاكر لا قسم", () => {
    expect(render([])).toBe("");
  });

  it("المرفق مرة واحدة في كل تذكرة، وسطر التوفير في الأسبوع وحده", () => {
    const html = render([DAY, WEEK]);
    expect(html).toContain('id="passes"');
    expect(html).toContain('data-pass="day-pass"');
    expect(html).toContain('data-pass="week-pass"');
    expect(count(html, "المسبح")).toBe(2);
    expect(count(html, 'data-testid="pass-value"')).toBe(1);
    expect(html).toContain(defaultDictionary("ar").memberships.passesNotice);
    expect(html).toContain(defaultDictionary("ar").plan.passStarts);
  });

  it("سطر «تبدأ من يوم الدفع» يغيب بقاعدة أخرى", () => {
    const html = render([{ ...DAY, startRule: "on_first_visit" }]);
    expect(html).not.toContain(defaultDictionary("ar").plan.passStarts);
    expect(html).not.toContain("pass-validity");
  });

  it("الشراء مغلق: واتساب بلا نموذج سلة", () => {
    const html = render([DAY, WEEK], false);
    expect(html).not.toContain("<form");
    expect(count(html, "https://wa.me/")).toBe(2);
  });

  it("عرض له نهاية: المشطوب والبديل وساعة الانتهاء، وما يُشتق من السعر يختفي معه", () => {
    const discount = {
      listPrice: WEEK.price,
      promotionName: { ar: "عرض", en: "Offer" },
      endsAt: new Date(Date.now() + 86_400_000),
    };
    const html = render([DAY, { ...WEEK, price: money(20_000), discount }]);
    expect(html).toContain('data-testid="was-price"');
    expect(html).toContain('data-testid="base-price"');
    expect(html).toContain("data-offer-expiry");
    expect(/<p class="[^"]*onlyOffer[^"]*" data-testid="pass-value"/u.test(html)).toBe(true);
  });
});
