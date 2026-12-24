import { describe, expect, it } from "vitest";
import { isMobileRequest } from "./request-device";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36";

describe("isMobileRequest", () => {
  it.each([
    ["آيفون", { "user-agent": IPHONE }, true],
    ["حاسب", { "user-agent": DESKTOP }, false],
    ["تلميح المتصفح يسبق نص المتصفح", { "user-agent": DESKTOP, "sec-ch-ua-mobile": "?1" }, true],
    ["تلميح غير الجوال", { "user-agent": "", "sec-ch-ua-mobile": "?0" }, false],
    ["بلا تعريف: لا تخمين", {}, undefined],
  ])("%s", (_label, values, expected) => {
    expect(isMobileRequest(new Headers(values as Record<string, string>))).toBe(expected);
  });
});
