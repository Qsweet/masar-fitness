import { describe, expect, it } from "vitest";
import { verificationMetadata } from "./verification";

const TOKENS = { google: "g-token", bing: "b-token", yandex: "y-token" };
const NONE = { google: null, bing: null, yandex: null };

describe("verificationMetadata", () => {
  it("الفهرسة مغلقة: لا وسم تحقق مهما ضُبط", () => {
    expect(verificationMetadata(false, TOKENS)).toEqual({});
  });

  it("الفهرسة مفتوحة: وسم لكل رمز مضبوط باسمه الرسمي", () => {
    expect(verificationMetadata(true, TOKENS)).toEqual({
      verification: { google: "g-token", yandex: "y-token", other: { "msvalidate.01": "b-token" } },
    });
  });

  it("رمز واحد ⇒ وسمه وحده؛ بلا رموز ⇒ لا شيء", () => {
    expect(verificationMetadata(true, { ...NONE, google: "g-token" })).toEqual({
      verification: { google: "g-token" },
    });
    expect(verificationMetadata(true, NONE)).toEqual({});
  });
});
