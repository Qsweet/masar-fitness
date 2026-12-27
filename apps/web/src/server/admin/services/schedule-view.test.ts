import type { AdminSlot } from "@masar/db";
import { describe, expect, it } from "vitest";
import { foldFree } from "./schedule-view";

/** القرار 189: يوم بستة وثلاثين موعدًا يظهر منه المحجوز والملغى، والخالي تحت سطر واحد. */
function day(count: number, booked: readonly number[], cancelled: readonly number[] = []) {
  return Array.from({ length: count }, (_, index): AdminSlot => {
    const startsAt = new Date(Date.UTC(2027, 0, 13, 5, index * 15));
    return {
      id: `s${String(index)}`,
      category: "personal_training",
      startsAt,
      endsAt: startsAt,
      capacity: 1,
      bookedCount: booked.includes(index) ? 1 : 0,
      open: !cancelled.includes(index),
      coach: { id: "c", name: { ar: "مدرب", en: "Coach" } },
    };
  });
}

describe("طيّ المواعيد الخالية", () => {
  it("اليوم القصير يظهر كله", () => {
    expect(foldFree(day(12, [1]))).toMatchObject({ folded: [] });
    expect(foldFree(day(12, [1])).shown).toHaveLength(12);
  });

  it("اليوم الطويل: المحجوز والملغى يظهران بترتيبهما، والخالي يُطوى", () => {
    const { shown, folded } = foldFree(day(36, [4, 20], [9]));
    expect(shown.map((slot) => slot.id)).toEqual(["s4", "s9", "s20"]);
    expect(folded).toHaveLength(33);
  });
});
