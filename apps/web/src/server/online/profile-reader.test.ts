import { describe, expect, it, vi } from "vitest";
import { readAnswers, readExtendedProfile, readMemberProfile } from "./profile-reader";
import { reveal } from "./vault";

vi.mock("./vault", () => ({ reveal: vi.fn() }));

describe("member profile projection", () => {
  it("opens once per portal read and isolates survey answers from metadata", () => {
    vi.mocked(reveal).mockReturnValueOnce({
      gender: "female",
      wake: "06:00",
      foods: ["rice"],
      privateNote: "excluded",
    });
    expect(readMemberProfile("order", "sealed")).toStrictEqual({
      meta: { gender: "female" },
      answers: { wake: "06:00", foods: ["rice"] },
    });
    expect(reveal).toHaveBeenCalledExactlyOnceWith("sealed", "profile:order");
  });
  it("isolates failures in each projection", () => {
    vi.mocked(reveal).mockReturnValueOnce({ gender: "invalid", wake: "05:00" });
    expect(readMemberProfile("order", "sealed")).toEqual({ meta: {}, answers: { wake: "05:00" } });
    vi.mocked(reveal).mockReturnValueOnce({ gender: "male", wake: false });
    expect(readMemberProfile("order", "sealed")).toEqual({ meta: { gender: "male" }, answers: {} });
  });
  it("keeps standalone readers compatible with partial profiles", () => {
    vi.mocked(reveal).mockReturnValueOnce({ wake: "06:00", goalId: "strength" });
    expect(readAnswers("order", "sealed")).toEqual({ wake: "06:00" });
    vi.mocked(reveal).mockReturnValueOnce({ wake: "06:00", goalId: "strength" });
    expect(readExtendedProfile("order", "sealed")).toStrictEqual({ goalId: "strength" });
  });
  it("returns empty projections for absent or unreadable profiles", () => {
    expect(readMemberProfile("order", null)).toEqual({ meta: {}, answers: {} });
    vi.mocked(reveal).mockImplementationOnce(() => {
      throw new Error("unreadable");
    });
    expect(readMemberProfile("order", "bad")).toEqual({ meta: {}, answers: {} });
  });
});
