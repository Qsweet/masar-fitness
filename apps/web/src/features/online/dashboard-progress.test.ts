import { expect, it } from "vitest";
import { countCompletedSessions } from "./dashboard-progress";

it("counts each completed current session once", () => {
  const done = { activityKey: "a", completedAt: new Date() };
  const events = [
    done,
    done,
    { ...done, activityKey: "removed" },
    { activityKey: "b", completedAt: null },
  ];
  expect(countCompletedSessions([{ key: "a" }, { key: "b" }], events)).toBe(1);
  expect(countCompletedSessions([], events)).toBe(0);
});
