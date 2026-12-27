import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PayMethod } from "@/config/payments";
import { PayActions } from "@/features/online/store-payment";
import { PaymentPanel } from "./payment-panel";
import type { PaymentPanelView } from "./payment-view";

/** الأزرار كما تصل من الخادم: الأساسي يرسل طريقة الجلسة المفتوحة، ولا طريقة مكررة. */
vi.mock("@/server/payments/actions", () => ({ payOrder: "/pay" }));
vi.mock("@/server/online/auth", () => ({ readPurchase: vi.fn() }));
vi.mock("@/server/online/auth-actions", () => ({ enterAfterPayment: "/enter" }));
vi.mock("@/server/online/purchase-actions", () => ({
  ...{ enterPreview: "/enter", settlePreview: "/settle", startOnlinePayment: "/start" },
}));
vi.mock("@/server/checkout/throttle", () => ({ requestIp: vi.fn() }));
vi.mock("@/server/db", () => ({ getDb: vi.fn() }));
vi.mock("@/server/payments/throttle", () => ({ allowPaymentCheck: vi.fn() }));
vi.mock("@/server/payments/verify", () => ({ verifyOrderPayment: vi.fn() }));
// شعارات الصور بلا أبعاد خارج بناء Next، ولا صلة لها بالأزرار
vi.mock("./payment-logos", () => ({
  ...{ ApplePayLogo: () => null, MadaLogo: () => null },
  ...{ TabbyLogo: () => null, TamaraLogo: () => null },
}));
vi.mock("@/components/ui/payment-brand-logos", () => ({ PaymentBrandLogos: () => null }));
vi.mock("@masar/payments", () => ({ bnplAvailability: () => ({ tabby: true, tamara: true }) }));

afterEach(() => {
  vi.clearAllMocks();
});

function view(payMethod: PayMethod): PaymentPanelView {
  return {
    ...{ state: "resume", title: "الدفع", lead: "", payLabel: "أكمل الدفع", payMethod },
    ...{
      refresh: null,
      whatsapp: { href: "/wa", label: "واتساب" },
      notice: null,
      demoNotice: null,
    },
    ...{ installments: true, token: "t", locale: "ar" },
  };
}

function methods(html: string): string[] {
  const buttons = html.match(/<button[^>]*name="method"[^>]*>/gu) ?? [];
  return buttons.map((button) => /value="([^"]+)"/u.exec(button)?.[1] ?? "");
}

describe.each([
  ["moyasar", ["moyasar", "tabby", "tamara"]],
  ["tabby", ["tabby", "moyasar", "tamara"]],
  ["tamara", ["tamara", "moyasar", "tabby"]],
] as const)("جلسة %s", (method, expected) => {
  it("صفحة طلب النادي", () => {
    const html = renderToStaticMarkup(createElement(PaymentPanel, { view: view(method) }));
    expect(methods(html)).toEqual(expected);
  });

  it("صفحة دفع يلا ستارت", () => {
    const html = renderToStaticMarkup(
      createElement(PayActions, { preview: false, method, accessDays: 365 }),
    );
    expect(methods(html)).toEqual(expected);
  });
});

describe("مدة لا تُقسَّط (القرار 198)", () => {
  it("طلب النادي ويلا ستارت: البطاقة وحدها", () => {
    const panel = { ...view("moyasar"), installments: false };
    const club = renderToStaticMarkup(createElement(PaymentPanel, { view: panel }));
    const props = { preview: false, method: "moyasar", accessDays: 90 } as const;
    const online = renderToStaticMarkup(createElement(PayActions, props));
    expect([methods(club), methods(online)]).toEqual([["moyasar"], ["moyasar"]]);
  });
});

describe("بدء الدفع من صفحة الطلب (القرار 204)", () => {
  function startForm(installments: boolean): string {
    const start = {
      ...view("moyasar"),
      state: "pay",
      payLabel: "ادفع الآن",
      installments,
    } as const;
    const html = renderToStaticMarkup(createElement(PaymentPanel, { view: start }));
    return /<form.*<\/form>/su.exec(html)?.[0] ?? "";
  }

  it("الطرق حقول اختيار داخل النموذج، والزر لا يرسل طريقة تغلب المختارة", () => {
    const form = startForm(true);
    const radios = form.match(/<input type="radio" name="method"[^>]*>/gu) ?? [];
    expect(radios.map((radio) => /value="([^"]+)"/u.exec(radio)?.[1])).toEqual([
      ...["moyasar", "tabby", "tamara"],
    ]);
    expect(methods(form)).toEqual([]);
    expect(form).toContain('data-testid="pay-now"');
  });

  it("مدة لا تُقسَّط: البطاقة وحدها حقل مخفي بلا اختيار", () => {
    const form = startForm(false);
    expect(form).not.toContain('type="radio"');
    expect(form).toContain('<input type="hidden" name="method" value="moyasar"/>');
  });
});
