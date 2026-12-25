import { beforeEach, describe, expect, it, vi } from "vitest";

const settleTopup = vi.fn(() => Promise.resolve({ kind: "not_paid" }));
vi.mock("@masar/payments", () => ({ settleTopup }));
const findMany = vi.fn(() =>
  Promise.resolve([{ providerSessionId: "s-2" }, { providerSessionId: "s-1" }]),
);
const runtime = { providerId: "moyasar" };
vi.mock("./runtime", () => ({
  getPayments: () => ({
    deps: { provider: { id: runtime.providerId }, db: { walletTopup: { findMany } } },
  }),
}));

const { verifyPendingWalletTopupsForCustomer } = await import("./pending-topups");

beforeEach(() => {
  vi.clearAllMocks();
  runtime.providerId = "moyasar";
});

describe("verifyPendingWalletTopupsForCustomer", () => {
  it("يسوّي معلّقات العميل نفسه وحده وبمزوّد هذا النشر", async () => {
    await verifyPendingWalletTopupsForCustomer("customer-1");
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          customerId: "customer-1",
          provider: "moyasar",
          status: "pending",
        }) as unknown,
      }),
    );
    expect(settleTopup.mock.calls).toEqual([
      [expect.anything(), { sessionId: "s-2", paymentId: null }, "return"],
      [expect.anything(), { sessionId: "s-1", paymentId: null }, "return"],
    ]);
  });

  it("مزوّد الاختبار لا يُسأل عن شحن", async () => {
    runtime.providerId = "fake";
    await verifyPendingWalletTopupsForCustomer("customer-1");
    expect(findMany).not.toHaveBeenCalled();
  });
});
