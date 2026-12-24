import { describe, expect, it } from "vitest";
import type { ProviderPaymentSnapshot, ProviderPaymentState } from "./snapshot";
import type { ProviderSessionSnapshot } from "./snapshot";
import { decideTopup, type TopupFacts } from "./topup";

const AMOUNT = 25_000;
const TOPUP: TopupFacts = {
  id: "0193a000-0000-7000-8000-000000000001",
  status: "pending",
  provider: "fake",
  providerSessionId: "session-1",
  providerPaymentId: null,
  amountMinor: AMOUNT,
  currency: "SAR",
};
const SETTLED: TopupFacts = { ...TOPUP, status: "settled", providerPaymentId: "pay-1" };

function payment(
  state: ProviderPaymentState,
  overrides: Partial<ProviderPaymentSnapshot> = {},
): ProviderPaymentSnapshot {
  return {
    paymentId: "pay-1",
    state,
    rawStatus: state,
    amountMinor: AMOUNT,
    currency: "SAR",
    sessionId: "session-1",
    method: "mada",
    couponApplied: false,
    ...overrides,
  };
}

function session(
  payments: readonly ProviderPaymentSnapshot[],
  overrides: Partial<ProviderSessionSnapshot> = {},
): ProviderSessionSnapshot {
  return {
    provider: "fake",
    sessionId: "session-1",
    mode: "test",
    state: "open",
    rawStatus: "open",
    attemptId: TOPUP.id,
    payments,
    ...overrides,
  };
}

const CLOSED = { state: "closed" } as const;
const kinds = (topup: TopupFacts, snapshot: ProviderSessionSnapshot) =>
  decideTopup(topup, snapshot).alerts.map((alert) => alert.kind);

describe("decideTopup", () => {
  it.each(["pending", "expired", "failed"] as const)(
    "دفعة مطابقة تُضاف والشحن %s: المال الذي وصل لا يُهمل",
    (status) => {
      const decision = decideTopup({ ...TOPUP, status }, session([payment("paid")], CLOSED));
      expect(decision.credit?.paymentId).toBe("pay-1");
      expect(decision).toMatchObject({ close: null, alerts: [] });
    },
  );

  it("جلسة مغلقة بلا دفعات تنتهي، وبدفعات فاشلة فقط تفشل", () => {
    expect(decideTopup(TOPUP, session([], CLOSED)).close).toBe("expired");
    expect(decideTopup(TOPUP, session([payment("failed")], CLOSED)).close).toBe("failed");
  });

  it.each(["in_progress", "authorized", "indeterminate"] as const)(
    "دفعة %s على جلسة مغلقة: لا إضافة ولا إنهاء",
    (state) => {
      const decision = decideTopup(TOPUP, session([payment(state)], CLOSED));
      expect(decision).toEqual({ credit: null, close: null, alerts: [] });
    },
  );

  it.each(["open", "indeterminate"] as const)("جلسة %s بلا دفعات تبقى معلّقة", (state) => {
    expect(decideTopup(TOPUP, session([], { state }))).toMatchObject({ credit: null, close: null });
  });

  it.each([
    ["amount_mismatch", { amountMinor: AMOUNT - 1 }],
    ["currency_mismatch", { currency: "USD" }],
    ["coupon_applied_by_provider", { couponApplied: true }],
  ] as const)("مال لا يطابق الشحن (%s): تنبيه بلا إضافة ولا إنهاء", (kind, overrides) => {
    const decision = decideTopup(TOPUP, session([payment("paid", overrides)], CLOSED));
    expect(decision).toMatchObject({ credit: null, close: null });
    expect(decision.alerts.map((alert) => alert.kind)).toEqual([kind]);
  });

  it("مستردة قبل إضافتها: تنبيه، ولا يُنهى الشحن آليًّا", () => {
    const decision = decideTopup(TOPUP, session([payment("refunded")], CLOSED));
    expect(decision).toMatchObject({ credit: null, close: null });
    expect(decision.alerts[0]?.kind).toBe("provider_reversed");
  });

  it.each(["refunded", "voided"] as const)("مسوّى صارت دفعته %s: تنبيه عكس فقط", (state) => {
    const decision = decideTopup(SETTLED, session([payment(state)]));
    expect(decision).toMatchObject({ credit: null, close: null });
    expect(decision.alerts[0]?.kind).toBe("provider_reversed");
  });

  it("مسوّى سليم: لا شيء. ودفعة ثانية على جلسته: تنبيه بلا إضافة", () => {
    expect(kinds(SETTLED, session([payment("paid")]))).toEqual([]);
    const second = payment("paid", { paymentId: "pay-2" });
    const decision = decideTopup(SETTLED, session([payment("paid"), second]));
    expect(decision.credit).toBeNull();
    expect(decision.alerts.map((alert) => alert.kind)).toEqual(["order_already_paid"]);
  });

  it("لقطة لا تخص هذا الشحن لا يُطبَّق منها شيء", () => {
    const paid = payment("paid");
    expect(kinds(TOPUP, session([paid], { attemptId: "other" }))).toEqual(["unknown_reference"]);
    expect(kinds(TOPUP, session([paid], { sessionId: "s-2" }))).toEqual(["unknown_reference"]);
    const foreign = session([payment("paid", { sessionId: "s-2" })]);
    expect(decideTopup(TOPUP, foreign).credit).toBeNull();
  });
});
