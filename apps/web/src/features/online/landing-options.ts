import type { OnlineGender, OnlineGoalId } from "@masar/domain";

export function buildOfferHref(base: string, gender: OnlineGender, goal: OnlineGoalId): string {
  const [path = base, existingQuery = ""] = base.split("?");
  const qs = new URLSearchParams(existingQuery);
  qs.set("gender", gender);
  qs.set("goal", goal);
  return `${path}?${qs.toString()}`;
}
