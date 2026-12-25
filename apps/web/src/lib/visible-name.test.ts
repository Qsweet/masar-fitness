import { describe, expect, it } from "vitest";
import { visibleName } from "./visible-name";

describe("visibleName", () => {
  it.each([
    ["\u3164", ""],
    ["\u2800\u2800", ""],
    ["\u200b\u200d\ufeff", ""],
    ["\u115F \uFFA0\t", ""],
    ["  خالد\t\u0000 العتيبي\u200f ", "خالد العتيبي"],
    ["Sara  Ali", "Sara Ali"],
  ])("%j ← %j", (typed, kept) => {
    expect(visibleName(typed)).toBe(kept);
  });
});
