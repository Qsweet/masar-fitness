import { describe, expect, it } from "vitest";
import { parseTabbyPayment } from "./tabby-payment";
import { tabbyReading } from "./tabby-reading";
import { tamaraReading } from "./tamara-reading";

function tabby(overrides: Record<string, unknown>) {
  const body = {
    ...{ id: "p-1", status: "CREATED", amount: "1499.50", currency: "SAR" },
    ...{ order: { reference_id: "MSR-1" }, captures: [], refunds: [], ...overrides },
  };
  const snapshot = parseTabbyPayment(body);
  if (snapshot === null) throw new Error("fixture");
  return tabbyReading(snapshot, "p-1", "live");
}

const FULL = [{ amount: "1499.50" }];

describe("tabbyReading", () => {
  it.each([
    ["CREATED", {}, "open", null],
    ["AUTHORIZED", {}, "open", "authorized"],
    ["AUTHORIZED", { captures: FULL }, "open", "in_progress"],
    ["AUTHORIZED", { captures: [{ amount: "1.00" }] }, "open", "indeterminate"],
    ["AUTHORIZED", { captures: "x" }, "open", "indeterminate"],
    ["CLOSED", { captures: FULL }, "closed", "paid"],
    ["CLOSED", {}, "closed", "voided"],
    ["CLOSED", { captures: FULL, refunds: [{ amount: "1.00" }] }, "closed", "refunded"],
    ["CLOSED", { refunds: "x" }, "closed", "indeterminate"],
    ["REJECTED", {}, "closed", "failed"],
    ["EXPIRED", {}, "closed", null],
    ["SOMETHING_NEW", {}, "indeterminate", null],
  ] as const)("%s %j ⇒ جلسة %s ودفعة %s", (status, extra, state, payment) => {
    const reading = tabby({ status, ...extra });
    expect([reading.state, reading.payment?.state ?? null]).toEqual([state, payment]);
  });

  it("CLOSED بتحصيل جزئي: مبلغ المحصَّل لا مبلغ الدفعة، فترفضه التسوية", () => {
    const reading = tabby({ status: "CLOSED", captures: [{ amount: "100.00" }] });
    expect(reading.payment).toMatchObject({ state: "paid", amountMinor: 10_000 });
  });

  it("البيئة من is_test، وبغيابه من المفتاح", () => {
    expect(tabby({ is_test: true }).mode).toBe("test");
    expect(tabby({ is_test: false }).mode).toBe("live");
    expect(tabby({}).mode).toBe("live");
  });
});

describe("tamaraReading", () => {
  const money = (amount: number) => ({ amount, currency: "SAR" });
  const read = (status: string, extra: Record<string, unknown> = {}) =>
    tamaraReading(
      {
        ...{ order_id: "o-1", order_reference_id: "MSR-1", status },
        total_amount: money(1499.5),
        ...extra,
      },
      "o-1",
      "test",
    );

  it.each([
    ["partially_refunded", { refunded_amount: money(250.25) }, 25_025],
    ["partially_refunded", {}, undefined],
    ["fully_refunded", {}, 149_950],
    ["fully_captured", {}, undefined],
  ])("%s %o ⇒ المسترد %s (القرار 208)", (status, extra, minor) => {
    expect(read(status, extra)?.payment?.refundedMinor).toBe(minor);
  });

  it.each([
    ["new", "open", null],
    ["approved", "open", "authorized"],
    ["authorised", "closed", "paid"],
    ["fully_captured", "closed", "paid"],
    ["canceled", "closed", "voided"],
    ["partially_refunded", "closed", "refunded"],
    ["fully_refunded", "closed", "refunded"],
    ["declined", "closed", "failed"],
    ["expired", "closed", null],
    ["something_new", "indeterminate", null],
  ] as const)("%s ⇒ جلسة %s ودفعة %s", (status, state, payment) => {
    const reading = read(status);
    expect([reading?.state, reading?.payment?.state ?? null]).toEqual([state, payment]);
  });

  it("تحصيل أو إلغاء جزئي: المبلغ الفعلي لا الإجمالي، وغير المقروء صفر لا يُسوّى", () => {
    const captured = read("partially_captured", { captured_amount: money(100) });
    expect(captured?.payment?.amountMinor).toBe(10_000);
    const updated = read("updated", { canceled_amount: money(499.5) });
    expect(updated?.payment?.amountMinor).toBe(100_000);
    expect(read("updated")?.payment?.amountMinor).toBe(0);
    expect(read("authorised", { total_amount: null })?.payment?.amountMinor).toBe(0);
  });

  it("رد لطلب آخر: null", () => {
    expect(tamaraReading({ order_id: "o-2", status: "authorised" }, "o-1", "test")).toBeNull();
  });
});
