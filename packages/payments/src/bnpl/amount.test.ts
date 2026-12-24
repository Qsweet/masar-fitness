import { describe, expect, it } from "vitest";
import { minorToMajorText, parseMajorAmount } from "./amount";

describe("parseMajorAmount", () => {
  it.each([
    ["1499.50", 149_950],
    ["1499.5", 149_950],
    ["1499", 149_900],
    ["0.07", 7],
    ["0", 0],
    // قيم يخطئ فيها الضرب العائم: 1.15*100 = 114.99999999999999 و 8.2*100 = 819.9999999999999
    ["1.15", 115],
    ["8.20", 820],
    ["4.35", 435],
    ["999999999.99", 99_999_999_999],
    [1499.5, 149_950],
    [1.15, 115],
    [200, 20_000],
  ])("%j ⇒ %i هللة بلا خطأ عائم", (value, minor) => {
    expect(parseMajorAmount(value)).toBe(minor);
  });

  it.each([
    "abc",
    "",
    " 10.00",
    "10.00 ",
    "-5.00",
    "+5.00",
    "699.999",
    "1e3",
    "1,499.50",
    ".50",
    "10.",
    "0x10",
    "NaN",
    "Infinity",
    "١٠",
    "1234567890.00",
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -1,
    1.005,
    0.1 + 0.2,
    1e21,
    null,
    undefined,
    true,
    {},
    ["10.00"],
  ])("مرفوض: %j", (value) => {
    expect(parseMajorAmount(value)).toBeNull();
  });
});

describe("minorToMajorText", () => {
  it.each([
    [149_950, "1499.50"],
    [7, "0.07"],
    [100, "1.00"],
    [115, "1.15"],
    [0, "0.00"],
  ])("%i هللة ⇒ «%s»", (minor, text) => {
    expect(minorToMajorText(minor)).toBe(text);
    expect(parseMajorAmount(text)).toBe(minor);
  });
});
