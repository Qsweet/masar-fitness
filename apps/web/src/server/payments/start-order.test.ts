import { afterEach, describe, expect, it, vi } from "vitest";
import type { PaymentRuntime } from "./runtime";

const limits = { ip: true, global: true };
const allowPaymentStart = vi.fn(() => limits.ip);
const allowPaymentStartGlobally = vi.fn(() => limits.global);
vi.mock("./throttle", () => ({ allowPaymentStart, allowPaymentStartGlobally }));
vi.mock("../checkout/throttle", () => ({ requestIp: () => Promise.resolve("203.0.113.7") }));
vi.mock("../env", () => ({ getEnv: () => ({ SITE_URL: "https://club.example" }) }));
vi.mock("../checkout/failure", () => ({ guardCheckout: vi.fn() }));
vi.mock("./bnpl-engine", () => ({ refreshBeforeStart: vi.fn() }));
vi.mock("./bnpl-start", () => ({ startBnplPayment: vi.fn() }));
vi.mock("./request-device", () => ({ requestIsMobile: vi.fn() }));

const { allowOrderPaymentStart, throttledOrderPath } = await import("./start-order");

function runtime(providerId: string): PaymentRuntime {
  return { deps: { provider: { id: providerId } }, fakeStore: null } as unknown as PaymentRuntime;
}

afterEach(() => {
  limits.ip = true;
  limits.global = true;
  vi.clearAllMocks();
});

describe("حد بدء الدفع (زر صفحة الطلب وزر صفحة الشراء)", () => {
  it("حد العنوان يُفحص بعنوان الطلب، وتجاوزه يمنع", async () => {
    expect(await allowOrderPaymentStart(runtime("moyasar"))).toBe(true);
    expect(allowPaymentStart).toHaveBeenCalledWith("203.0.113.7");
    limits.ip = false;
    expect(await allowOrderPaymentStart(runtime("moyasar"))).toBe(false);
  });

  it("السقف العام مع مزوّد حقيقي وحده: مزوّد الاختبار لا يستهلكه", async () => {
    limits.global = false;
    expect(await allowOrderPaymentStart(runtime("moyasar"))).toBe(false);
    allowPaymentStartGlobally.mockClear();
    expect(await allowOrderPaymentStart(runtime("fake"))).toBe(true);
    expect(allowPaymentStartGlobally).not.toHaveBeenCalled();
  });

  it("تنبيه الحد على صفحة الطلب بلغة العميل", () => {
    expect(throttledOrderPath("en", "t")).toBe("/en/checkout/orders/t?pay=throttled");
    expect(throttledOrderPath("ar", "t")).toBe("/checkout/orders/t?pay=throttled");
  });
});
