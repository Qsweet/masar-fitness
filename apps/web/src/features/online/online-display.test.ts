import { describe, expect, it } from "vitest";
import { computeJourneyProgress, visibleNotice } from "./online-display";

const DAY = 86_400_000;
const GRANTED = new Date("2026-12-01T09:00:00.000Z");
const at = (days: number) => new Date(GRANTED.getTime() + days * DAY);
const PLAIN = { grantedAt: GRANTED, expiresAt: at(42), offer: { accessDays: 42 }, freeze: null };
/** جُمّد 14 يومًا كاملة وأُغلق، فامتدت النهاية بالقدر نفسه. */
const FROZEN = { ...PLAIN, expiresAt: at(56), freeze: { creditedMs: 14 * DAY } };

describe("computeJourneyProgress", () => {
  it.each([
    [0, 1, 42],
    [10, 11, 32],
    [41.5, 42, 1],
    [42, 42, 0],
  ])("بلا تجميد بعد %s يومًا: اليوم %s والمتبقي %s", (elapsed, currentDay, remaining) => {
    expect(computeJourneyProgress(PLAIN, at(elapsed))).toMatchObject({
      currentDay,
      remaining,
      total: 42,
    });
  });

  it.each([
    [24, 11, 32],
    [40, 27, 16],
    [55.5, 42, 1],
    [70, 42, 0],
  ])("بعد تجميد 14 يومًا مغلق، بعد %s يومًا: اليوم %s والمتبقي %s", (elapsed, day, remaining) => {
    const journey = computeJourneyProgress(FROZEN, at(elapsed));
    expect(journey).toMatchObject({ currentDay: day, remaining, total: 42 });
    expect(journey.pct).toBe(Math.round((day / 42) * 100));
  });

  it("حساب مجدَّد: يوم المدة الجارية من برنامجها، والمتبقي للحساب كله", () => {
    const first = { ...PLAIN, expiresAt: at(84), periodEndsAt: at(42) };
    expect(computeJourneyProgress(first, at(10))).toMatchObject({ currentDay: 11, remaining: 74 });
    const second = { ...PLAIN, expiresAt: at(84), periodEndsAt: at(84) };
    expect(computeJourneyProgress(second, at(43))).toMatchObject({ currentDay: 2, remaining: 41 });
  });

  it("اليوم بين 1 والمدة دائمًا، والتجميد المفتوح بلا رصيد بعد لا يُطرح", () => {
    for (let elapsed = -1; elapsed <= 90; elapsed += 1) {
      const { currentDay } = computeJourneyProgress(FROZEN, at(elapsed));
      expect(currentDay).toBeGreaterThanOrEqual(1);
      expect(currentDay).toBeLessThanOrEqual(42);
    }
    const open = { ...PLAIN, freeze: { creditedMs: null } };
    expect(computeJourneyProgress(open, at(10)).currentDay).toBe(11);
    expect(computeJourneyProgress({ ...PLAIN, grantedAt: null, expiresAt: null })).toMatchObject({
      currentDay: 1,
      remaining: 41,
    });
  });
});

it("إشعار التجميد يُعرض والتجميد قائم فقط، وبقية الإشعارات كما هي", () => {
  expect(visibleNotice("frozen", true)).toBe("frozen");
  expect(visibleNotice("frozen", false)).toBeUndefined();
  expect(visibleNotice("saved", false)).toBe("saved");
  expect(visibleNotice(["frozen"], true)).toBeUndefined();
});
