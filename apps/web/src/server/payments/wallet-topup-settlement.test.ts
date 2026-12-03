import type { ProviderPaymentSnapshot } from "@masar/domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { findMatchingPaidTopupPayment } = await import("./wallet-topup-settlement");

const BASE_PAYMENT: ProviderPaymentSnapshot = {
  paymentId: "pay_123",
  state: "paid",
  rawStatus: "paid",
  amountMinor: 25_000,
  currency: "SAR",
  sessionId: "inv_123",
  method: "mada",
  couponApplied: false,
};

describe("findMatchingPaidTopupPayment", () => {
  it("accepts exact paid SAR payment without external coupon", () => {
    const matched = findMatchingPaidTopupPayment([BASE_PAYMENT], 25_000, "SAR");
    expect(matched?.paymentId).toBe("pay_123");
  });

  it("rejects mismatched amount", () => {
    expect(findMatchingPaidTopupPayment([BASE_PAYMENT], 50_000, "SAR")).toBeNull();
  });

  it("rejects non-paid or coupon-applied payments", () => {
    expect(
      findMatchingPaidTopupPayment(
        [
          { ...BASE_PAYMENT, state: "failed" },
          { ...BASE_PAYMENT, couponApplied: true },
        ],
        25_000,
        "SAR",
      ),
    ).toBeNull();
  });
});
