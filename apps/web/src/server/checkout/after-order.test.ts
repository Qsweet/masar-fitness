import { afterEach, describe, expect, it, vi } from "vitest";

const TOKEN = "a".repeat(43);
const ORDER = { orderId: "order-1", reference: "MSR-0000001", publicToken: TOKEN, replayed: false };
const REVIEW = `/en/checkout/orders/${TOKEN}`;
const PROVIDER_PAGE = "https://pay.example/session";
const VIEW = { id: "order-1" };
const RUNTIME = { deps: {}, fakeStore: null };

const world = { payments: RUNTIME as typeof RUNTIME | null, wallet: 0, allowed: true };
vi.mock("../payments/runtime", () => ({ getPayments: () => world.payments }));
const walletBalanceForOrder = vi.fn(() => Promise.resolve(world.wallet));
vi.mock("./wallet-balance", () => ({ walletBalanceForOrder }));
const orderPaymentTarget = vi.fn(() => Promise.resolve(PROVIDER_PAGE));
const allowOrderPaymentStart = vi.fn(() => Promise.resolve(world.allowed));
vi.mock("../payments/start-order", () => ({
  allowOrderPaymentStart,
  orderPaymentTarget,
  throttledOrderPath: (locale: string, token: string) =>
    `/${locale}/checkout/orders/${token}?pay=throttled`,
}));
const getOrderView = vi.fn<() => Promise<typeof VIEW | undefined>>(() => Promise.resolve(VIEW));
vi.mock("./order-view", () => ({ getOrderView }));
const logCheckoutFailure = vi.fn();
vi.mock("./failure", () => ({ logCheckoutFailure }));

const { afterOrderPath } = await import("./after-order");

function go(method: "moyasar" | "tabby" | "tamara" = "moyasar") {
  return afterOrderPath({ order: ORDER, locale: "en", method });
}

afterEach(() => {
  world.payments = RUNTIME;
  world.wallet = 0;
  world.allowed = true;
  vi.clearAllMocks();
});

describe("وجهة المشتري بعد إنشاء الطلب", () => {
  it("مزوّد مضبوط ⇒ صفحة المزوّد بالطريقة المختارة، للطلب المنشأ برمزه", async () => {
    expect(await go("tamara")).toBe(PROVIDER_PAGE);
    expect(orderPaymentTarget).toHaveBeenCalledWith({
      payments: RUNTIME,
      order: VIEW,
      locale: "en",
      token: TOKEN,
      method: "tamara",
    });
  });

  it("بلا مزوّد دفع (ومنه معاينة الشراء) ⇒ صفحة الطلب، بلا أي بدء دفع ولا قراءة", async () => {
    world.payments = null;
    expect(await go()).toBe(REVIEW);
    expect(walletBalanceForOrder).not.toHaveBeenCalled();
    expect(allowOrderPaymentStart).not.toHaveBeenCalled();
    expect(orderPaymentTarget).not.toHaveBeenCalled();
  });

  it("لصاحب الطلب رصيد محفظة ⇒ صفحة الطلب ليختار بين المحفظة والبطاقة", async () => {
    world.wallet = 5_000;
    expect(await go()).toBe(REVIEW);
    expect(orderPaymentTarget).not.toHaveBeenCalled();
  });

  it("تجاوز حد بدء الدفع ⇒ صفحة الطلب بتنبيه «محاولات كثيرة»، والطلب قائم", async () => {
    world.allowed = false;
    expect(await go()).toBe(`${REVIEW}?pay=throttled`);
    expect(orderPaymentTarget).not.toHaveBeenCalled();
  });

  it("عطل بعد الإنشاء لا يضيّع الطلب: يُسجَّل منقّحًا والوجهة صفحة الطلب", async () => {
    orderPaymentTarget.mockRejectedValueOnce(new Error("db down: +966551234567"));
    expect(await go()).toBe(REVIEW);
    expect(logCheckoutFailure).toHaveBeenCalledWith(
      "checkout.pay_after_order_failed",
      expect.any(Error),
    );
    getOrderView.mockResolvedValueOnce(undefined);
    expect(await go()).toBe(REVIEW);
  });
});
