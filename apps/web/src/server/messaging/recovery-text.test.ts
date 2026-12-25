import { describe, expect, it, vi } from "vitest";
import { sarAmountText } from "./amount-text";
import { recoveryMessageText } from "./recovery-text";

vi.mock("server-only", () => ({}));
/** شرطة ختامية في `SITE_URL` لا تتكرر في الرابط. */
vi.mock("@/server/env", () => ({ getEnv: () => ({ SITE_URL: "https://shop.example.test/" }) }));

const ORDER = {
  reference: "MA-000123",
  customerName: "سارة",
  totalMinor: 149_900,
  publicToken: "public-token-abc",
  locale: "ar",
};

describe("نص تذكير الطلب غير المكتمل", () => {
  it("بالعربية: الاسم والمرجع والمبلغ بلا كسور ورابط صفحة الطلب", () => {
    expect(recoveryMessageText(ORDER)).toBe(
      "أهلًا سارة، لاحظنا أن طلبك في مسار الأبطال (MA-000123) بقيمة 1499 ر.س لم يكتمل بعد.\nيمكنك إتمام الاشتراك مباشرة من هنا قبل انتهاء المهلة:\nhttps://shop.example.test/ar/checkout/orders/public-token-abc",
    );
  });

  it("بغير العربية: النص الإنجليزي ورابط النسخة الإنجليزية", () => {
    expect(recoveryMessageText({ ...ORDER, customerName: "Sara", locale: "en" })).toBe(
      "Hi Sara, your Masar Al-Abtal order (MA-000123) for 1499 SAR is still awaiting payment.\nComplete your membership here:\nhttps://shop.example.test/en/checkout/orders/public-token-abc",
    );
  });
});

describe("المبلغ في نص الرسالة", () => {
  it("صحيح بلا كسر، وغير الصحيح بكسرين", () => {
    expect(sarAmountText(149_900)).toBe("1499");
    expect(sarAmountText(149_950)).toBe("1499.50");
    expect(sarAmountText(5)).toBe("0.05");
  });
});
