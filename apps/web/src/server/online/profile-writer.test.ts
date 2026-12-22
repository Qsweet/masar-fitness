import { expect, it, vi } from "vitest";
import { patchEnrollmentMeta } from "./profile-writer";

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), updateMany: vi.fn() }));
vi.mock("../db", () => ({ getDb: () => ({ digitalEnrollment: mocks }) }));
vi.mock("./auth", () => ({ currentEnrollment: () => Promise.resolve({ orderId: "a" }) }));
vi.mock("./vault", () => ({
  reveal: (value: string) => JSON.parse(value) as unknown,
  protect: (value: unknown) => JSON.stringify(value),
}));
it("retries against the latest revision and keeps survey and unknown fields", async () => {
  const latest = { wake: "06:00", futureField: true, gender: "female" };
  mocks.findUnique
    .mockResolvedValueOnce({ orderId: "a", profile: null, profileRevision: 0 })
    .mockResolvedValueOnce({ orderId: "a", profile: JSON.stringify(latest), profileRevision: 1 });
  mocks.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
  expect(await patchEnrollmentMeta((existing) => ({ ...existing, goalId: "strength" }))).toBe(true);
  expect(mocks.updateMany).toHaveBeenLastCalledWith({
    where: { orderId: "a", profileRevision: 1 },
    data: {
      profile: JSON.stringify({ ...latest, goalId: "strength" }),
      profileRevision: { increment: 1 },
    },
  });
});
it("does not overwrite unreadable data", async () => {
  mocks.updateMany.mockClear();
  mocks.findUnique.mockResolvedValueOnce({ orderId: "a", profile: "bad", profileRevision: 1 });
  expect(await patchEnrollmentMeta((existing) => existing)).toBe(false);
  expect(mocks.updateMany).not.toHaveBeenCalled();
});
