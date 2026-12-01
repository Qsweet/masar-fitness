import { describe, expect, it } from "vitest";
import { buildShoppingList, computeGamification } from "./gamification";

describe("computeGamification", () => {
  it("computes consecutive streak, XP, rank, and unlocked badges", () => {
    const summary = computeGamification({
      activeDays: ["2026-11-30", "2026-11-29", "2026-11-28"],
      todayIso: "2026-11-30",
      completedSessions: 2,
      loggedSets: 6,
      hasReadiness: true,
      waterCupsToday: 8,
    });
    expect(summary.streakDays).toBe(3);
    expect(summary.xp).toBeGreaterThanOrEqual(400);
    expect(summary.rank).toBe("fighter");
    expect(summary.badges.find((b) => b.id === "streak_3")?.unlocked).toBe(true);
    expect(summary.badges.find((b) => b.id === "hydrated")?.unlocked).toBe(true);
    expect(summary.badges.find((b) => b.id === "streak_7")?.unlocked).toBe(false);
  });

  it("deduplicates and counts shopping list ingredients", () => {
    const list = buildShoppingList([
      { ingredients: ["شوفان", "موز", "حليب"] },
      { ingredients: ["شوفان", "بيض"] },
    ]);
    expect(list[0]).toEqual({ item: "شوفان", count: 2 });
    expect(list.length).toBe(4);
  });
});
