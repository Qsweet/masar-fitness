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
vi.mock("./payment-method-picker", () => ({ PaymentMethodPicker: () => null }));
vi.mock("@/components/ui/payment-brand-logos", () => ({ PaymentBrandLogos: () => null }));
vi.mock("@masar/payments", () => ({ bnplAvailability: () => ({ tabby: true, tamara: true }) }));

afterEach(() => {
  vi.clearAllMocks();
});

function view(payMethod: PayMethod): PaymentPanelView {
  return {
    ...{ state: "resume", title: "الدفع", lead: "", payLabel: "أكمل الدفع", payMethod },
    ...{ refresh: null, whatsapp: null, notice: null, demoNotice: null },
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
