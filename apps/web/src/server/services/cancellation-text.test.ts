import { describe, expect, it, vi } from "vitest";
import { cancellationMail } from "./cancellation-text";

vi.mock("../public-origin", () => ({ clubOrigin: () => "https://shop.example.test" }));

describe("نص رسالة الإلغاء", () => {
  it("اسم العميل والباقة نصّان: لا يدخلان HTML وسمًا", () => {
    const mail = cancellationMail({
      email: "a@example.test",
      locale: "ar",
      customerName: '<img src=x onerror="a">',
      reference: "MSR-1",
      publicToken: "token",
      packageName: { ar: "سباحة & لياقة", en: "Swim" },
      private: false,
      startsAt: new Date("2027-01-11T13:00:00Z"),
      extendedUntil: null,
    });
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("&lt;img src=x onerror=&quot;a&quot;&gt;");
    expect(mail.html).toContain("سباحة &amp; لياقة");
    expect(mail.text).toContain("سباحة & لياقة");
  });
});
