import { money } from "@masar/domain";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ getDb: () => ({}) }));

const { summarizeAbandoned } = await import("./abandoned");

type Row = Parameters<typeof summarizeAbandoned>[0][number];

function row(totalMinor: number, followedUp: boolean): Row {
  return {
    id: `order-${String(totalMinor)}`,
    reference: "MSR-0000001",
    customerName: "عميل اختبار",
    maskedPhone: "•••••0001",
    itemName: "اشتراك 3 أشهر",
    total: money(totalMinor),
    status: "pending_payment",
    createdAt: new Date("2026-12-01T09:00:00Z"),
    followedUp,
  };
}

describe("summarizeAbandoned", () => {
  it("يجمع بالهللة ويفصل ما توبع عمّا ينتظر", () => {
    const summary = summarizeAbandoned([
      row(69_900, false),
      row(99_950, true),
      row(149_900, false),
    ]);
    expect(summary.count).toBe(3);
    expect(summary.total).toEqual(money(319_750));
    expect(summary.waiting).toBe(2);
    expect(summary.followedUp).toBe(1);
  });

  it("قائمة فارغة: أصفار بعملة النادي الافتراضية", () => {
    expect(summarizeAbandoned([])).toEqual({
      count: 0,
      total: money(0),
      waiting: 0,
      followedUp: 0,
    });
  });
});
