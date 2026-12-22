import { parseOnlineGoalId } from "@masar/domain";
import { expect, it } from "vitest";
import { buildOfferHref } from "./landing-options";

it("preserves the actual offer and replaces stale checkout preferences", () => {
  expect(
    buildOfferHref("/online/program/a?ref=home&gender=male&goal=fitness", "female", "muscle"),
  ).toBe("/online/program/a?ref=home&gender=female&goal=muscle");
});
it.each(["fat_loss", "muscle", "strength", "recovery"] as const)(
  "preserves the selected %s goal through the checkout parser",
  (goal) => {
    const url = new URL(buildOfferHref("/online/program/a", "male", goal), "https://example.test");
    expect(url.searchParams.get("goal")).toBe(goal);
    expect(parseOnlineGoalId(url.searchParams.get("goal"))).toBe(goal);
  },
);
