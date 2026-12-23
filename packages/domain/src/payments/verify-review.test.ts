import { describe, expect, it } from "vitest";
import type { AttemptFacts, ProviderPaymentSnapshot, ProviderSessionSnapshot } from "./snapshot";
import { decideVerification } from "./verify";

const BEFORE = { now: new Date("2026-06-15T09:10:00Z"), stuckAlertAfterMs: 3_600_000 };

function attempt(overrides: Partial<AttemptFacts> = {}): AttemptFacts {
  return {
    id: "attempt-1",
    status: "pending",
    settled: false,
    provider: "tabby",
    providerMode: "test",
    providerSessionId: "session-1",
    providerPaymentId: null,
    deadlineAt: new Date("2026-06-15T09:25:00Z"),
    ...overrides,
  };
}

function payment(
  state: ProviderPaymentSnapshot["state"],
  overrides: Partial<ProviderPaymentSnapshot> = {},
): ProviderPaymentSnapshot {
  return {
    paymentId: "session-1",
    state,
    rawStatus: state,
    amountMinor: 90_000,
    currency: "SAR",
    sessionId: "session-1",
    method: null,
    couponApplied: false,
    ...overrides,
  };
}

function session(
  payments: readonly ProviderPaymentSnapshot[],
  overrides: Partial<ProviderSessionSnapshot> = {},
): ProviderSessionSnapshot {
  return {
    provider: "tabby",
    sessionId: "session-1",
    mode: "test",
    state: "open",
    rawStatus: "AUTHORIZED",
    attemptId: "attempt-1",
    payments,
    ...overrides,
  };
}

function kinds(decision: ReturnType<typeof decideVerification>): string[] {
  return decision.action === "ignore" ? [] : decision.incidents.map((incident) => incident.kind);
}

describe("decideVerification: دفعة وسمها المحوّل للمراجعة", () => {
  const review = { kind: "capture_failed", reason: "tabby_capture_http_400" } as const;

  it("مفوَّضة تحصيلها مرفوض: حادثة بالسبب، وتتقدم إلى authorized بلا تسوية", () => {
    const decision = decideVerification(
      attempt(),
      session([payment("authorized", { review })]),
      BEFORE,
    );
    expect(decision).toMatchObject({ action: "update", event: "authorize" });
    expect(decision).toMatchObject({
      incidents: [{ kind: "capture_failed", data: { reason: review.reason } }],
    });
  });

  it("مستردة قبل التسوية والجلسة مغلقة: المحاولة تنتهي ومعها الحادثة", () => {
    const reversed = { kind: "provider_reversed", reason: "tabby_refunded" } as const;
    const snapshot = session([payment("refunded", { review: reversed })], { state: "closed" });
    const decision = decideVerification(attempt(), snapshot, BEFORE);
    expect(decision).toMatchObject({ action: "update", event: "fail" });
    expect(kinds(decision)).toEqual(["provider_reversed"]);
  });

  it("على محاولة نهائية: لا تُهمل بصمت ولا تتغير الحالة", () => {
    const decision = decideVerification(
      attempt({ status: "expired" }),
      session([payment("authorized", { review })]),
      BEFORE,
    );
    expect(decision).toMatchObject({ action: "update", event: null });
    expect(kinds(decision)).toEqual(["capture_failed"]);
  });

  it("المدفوعة تُسوّى أولًا: الوسم لا يحجب المال", () => {
    const decision = decideVerification(attempt(), session([payment("paid", { review })]), BEFORE);
    expect(decision.action).toBe("settle");
  });
});
