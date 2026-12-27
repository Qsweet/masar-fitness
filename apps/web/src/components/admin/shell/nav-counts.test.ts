import { STAFF_ROLES } from "@masar/domain";
import { describe, expect, it, vi } from "vitest";
import { adminAr } from "@/i18n/admin/ar";

vi.mock("@/server/admin/cached-reads", () => ({
  awaitingPaymentCount: vi.fn(),
  clubDraftSummary: vi.fn(),
  waitingComplaintsCount: vi.fn(),
}));
const { navCounts } = await import("./nav-counts");

describe("عدّاد الشكاوى في القائمة (القرار 185)", () => {
  const holders = (complaints: boolean) =>
    STAFF_ROLES.filter(
      (role) =>
        navCounts(role, "club", adminAr.shell.counts, { complaints }).complaints !== undefined,
    );

  it("للمالك والمدير وحدهما، ولا يُطلب والعلم مغلق", () => {
    expect(holders(true).sort()).toEqual(["manager", "owner"]);
    expect(holders(false)).toEqual([]);
  });
});
