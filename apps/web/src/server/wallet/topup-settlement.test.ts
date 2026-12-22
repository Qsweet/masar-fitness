import { DomainError, err, ok } from "@masar/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PaymentRuntime } from "@/server/payments/runtime";

/** شحن المحفظة لا يُعلَّم مسوّى إلا بعد نجاح قيد الدفتر (A-13): دفعة مؤكدة بلا رصيد تبقى pending. */
const creditWalletLedger = vi.fn((): Promise<unknown> => Promise.resolve(ok({})));
vi.mock("@masar/db", () => ({ creditWalletLedger }));
vi.mock("@/server/payments/runtime", () => ({ getPayments: () => null }));

const { settleWalletTopupFromProvider } = await import("@/server/payments/wallet-topup-settlement");

const TOPUP = {
  id: "topup-1",
  clubId: "club-1",
  customerId: "customer-1",
  amountMinor: 25_000,
  bonusMinor: 0,
  currency: "SAR",
  status: "pending",
  idempotencyKey: "topup:key-1",
};
const PAID = {
  paymentId: "pay_1",
  state: "paid",
  rawStatus: "paid",
  amountMinor: TOPUP.amountMinor,
  currency: "SAR",
  sessionId: "inv_1",
  method: "mada",
  couponApplied: false,
};
const updateMany = vi.fn(() => Promise.resolve({ count: 1 }));

function runtime(payments: readonly unknown[]): PaymentRuntime {
  const deps = {
    db: { walletTopup: { findFirst: () => Promise.resolve(TOPUP), updateMany } },
    provider: {
      id: "test_pay",
      fetchSession: () => Promise.resolve(ok({ snapshot: { payments } })),
    },
  };
  return { deps } as unknown as PaymentRuntime;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("settleWalletTopupFromProvider", () => {
  it("دفعة مطابقة وقيد ناجح: يُعلَّم مسوّى بمفتاح الشحن نفسه", async () => {
    const result = await settleWalletTopupFromProvider(runtime([PAID]), "inv_1", null);
    expect(result).toEqual({ kind: "settled", topupId: TOPUP.id });
    expect(creditWalletLedger).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        idempotencyKey: TOPUP.idempotencyKey,
        amountMinor: TOPUP.amountMinor,
      }),
    );
    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it("قيد الدفتر مرفوض: لا يُعلَّم مسوّى ويبقى قابلًا لإعادة التسوية", async () => {
    creditWalletLedger.mockResolvedValueOnce(err(new DomainError("not_found", "wallet.not_found")));
    const result = await settleWalletTopupFromProvider(runtime([PAID]), "inv_1", null);
    expect(result).toEqual({ kind: "ledger_error" });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("بلا دفعة مطابقة: لا قيد ولا تعليم", async () => {
    const wrong = { ...PAID, amountMinor: TOPUP.amountMinor - 1 };
    const result = await settleWalletTopupFromProvider(runtime([wrong]), "inv_1", null);
    expect(result).toEqual({ kind: "not_paid" });
    expect(creditWalletLedger).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });
});
