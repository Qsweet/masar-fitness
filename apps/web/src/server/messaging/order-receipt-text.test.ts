import { afterEach, describe, expect, it, vi } from "vitest";
import { receiptMessageText } from "./order-receipt-text";

/** رابط الإيصال من `SITE_URL` وحده (مصدر الحقيقة)، لا من نطاق ثابت في الكود. */
const SITE_URL = "https://shop.example.test";
const ORDER = {
  reference: "MA-000123",
  publicToken: "public-token-abc",
  customerName: "سارة",
  totalMinor: 149_900,
  firstPaymentMinor: null,
  locale: "ar",
  items: [{ kind: "membership" }, { kind: "addon" }],
};

let yallaDomain: string | null = null;
vi.mock("@/server/env", () => ({
  getEnv: () => ({ SITE_URL, YALLA_START_DOMAIN: yallaDomain }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  yallaDomain = null;
});

describe("receiptMessageText", () => {
  it("طلب النادي: رابطه على نطاق SITE_URL وبلغة الطلب وباسم مسار الأبطال", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://wrong.example.test");
    const text = receiptMessageText(ORDER);
    expect(text).toContain(`${SITE_URL}/ar/checkout/orders/${ORDER.publicToken}`);
    expect(text).not.toContain("wrong.example.test");
    expect(text).toContain("1499 ر.س");
    expect(text).toContain("مسار الأبطال");
    expect(text).not.toContain("يلا ستارت");
  });

  it("الطلب الإنجليزي: رابط /en", () => {
    expect(receiptMessageText({ ...ORDER, locale: "en" })).toContain(
      `${SITE_URL}/en/checkout/orders/${ORDER.publicToken}`,
    );
  });

  it.each([
    [null, `${SITE_URL}/online/sign-in`],
    ["start.example.test", "https://start.example.test/online/sign-in"],
  ])("طلب يلا ستارت (المضيف %s) باسمها ورابط دخولها", (domain, link) => {
    yallaDomain = domain;
    const text = receiptMessageText({ ...ORDER, items: [{ kind: "digital_program" }] });
    expect(text).toContain("يلا ستارت");
    expect(text).not.toContain("مسار الأبطال");
    expect(text).not.toContain(ORDER.publicToken);
    expect(text.endsWith(`\n${link}`)).toBe(true);
  });

  it("طلب مقسَّط: الإجمالي وما دُفع منه، بلغتي الموقع", () => {
    const order = { ...ORDER, totalMinor: 149_900, firstPaymentMinor: 29_900 };
    expect(receiptMessageText({ ...order, locale: "ar" })).toContain(
      "الإجمالي: 1499 ر.س، دُفع منها الآن 299 ر.س\n",
    );
    expect(receiptMessageText({ ...order, locale: "en" })).toContain(
      "Total: 1499 SAR, 299 SAR paid now\n",
    );
  });
});
