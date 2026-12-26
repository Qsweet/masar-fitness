import { describe, expect, it } from "vitest";
import { decideRecordedRefund, parseRecordedRefund } from "./recorded-refund";

const PAID = { kind: "digital_program", status: "fulfilled", remainingMinor: 49_900 } as const;

describe("تسجيل استرداد كلي", () => {
  it.each(["paid", "fulfilled", "partially_refunded"] as const)("يُسجَّل لطلب %s", (status) => {
    expect(decideRecordedRefund({ ...PAID, status })).toEqual({ ok: true, value: "record" });
  });

  it.each([
    [{ kind: "membership" as const }, "refund.digital_only"],
    [{ kind: null }, "refund.digital_only"],
    [{ status: "refunded" as const }, "refund.already_recorded"],
    [{ status: "pending_payment" as const }, "refund.nothing_paid"],
    [{ status: "cancelled" as const }, "refund.nothing_paid"],
    [{ remainingMinor: 0 }, "refund.nothing_paid"],
  ])("يُرفض %o", (change, reason) => {
    expect(decideRecordedRefund({ ...PAID, ...change })).toMatchObject({ error: { reason } });
  });

  it("المرجع والسبب إلزاميان ومنظّفان", () => {
    const parsed = parseRecordedRefund({ reference: "  rf_123 ", reason: " طلب العميل " });
    expect(parsed).toEqual({ ok: true, value: { reference: "rf_123", reason: "طلب العميل" } });
    expect(parseRecordedRefund({ reference: "x", reason: "طلب العميل" })).toMatchObject({
      error: { reason: "refund.reference_invalid" },
    });
    expect(parseRecordedRefund({ reference: "rf_123", reason: "\u0000abc" })).toMatchObject({
      error: { reason: "refund.reason_invalid" },
    });
  });
});
