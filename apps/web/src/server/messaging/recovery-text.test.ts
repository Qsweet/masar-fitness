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
  expiresAt: new Date("2027-01-10T08:00:00Z"),
};
const BEFORE = new Date("2027-01-10T07:59:59Z");

describe("نص تذكير الطلب غير المكتمل", () => {
  it("بالعربية: الاسم والمرجع والمبلغ بلا كسور ورابط صفحة الطلب", () => {
    expect(recoveryMessageText(ORDER, BEFORE)).toBe(
      "أهلًا سارة، لاحظنا أن طلبك في مسار الأبطال (MA-000123) بقيمة 1499 ر.س لم يكتمل بعد.\nيمكنك إتمام الاشتراك مباشرة من هنا قبل انتهاء المهلة:\nhttps://shop.example.test/ar/checkout/orders/public-token-abc",
    );
  });

  it("بغير العربية: النص الإنجليزي ورابط النسخة الإنجليزية", () => {
    expect(recoveryMessageText({ ...ORDER, customerName: "Sara", locale: "en" }, BEFORE)).toBe(
      "Hi Sara, your Masar Al-Abtal order (MA-000123) for 1499 SAR is still awaiting payment.\nComplete your membership here:\nhttps://shop.example.test/en/checkout/orders/public-token-abc",
    );
  });

  it("بعد المهلة: بدء طلب جديد بالسعر الحالي، بلا مبلغ قديم ولا «قبل انتهاء المهلة»", () => {
    const text = recoveryMessageText(ORDER, ORDER.expiresAt);
    expect(text).toContain("وانتهت مهلته");
    expect(text).toContain("/ar/checkout/orders/public-token-abc");
    expect(text).not.toMatch(/1499|قبل انتهاء/u);
    expect(recoveryMessageText({ ...ORDER, locale: "en" }, ORDER.expiresAt)).toContain(
      "has expired",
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
