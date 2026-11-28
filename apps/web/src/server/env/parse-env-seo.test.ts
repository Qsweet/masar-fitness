import { describe, expect, it } from "vitest";
import { indexNowKeyPath } from "../../config/seo-env";
import { InvalidEnvError, parseEnv } from "./parse-env";

const base = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  SITE_URL: "https://example.com",
};
const KEY = "0123456789abcdef0123456789abcdef";

describe("INDEXNOW_KEY", () => {
  it("غيابه أو فراغه = لا مفتاح", () => {
    expect(parseEnv(base).INDEXNOW_KEY).toBeNull();
    expect(parseEnv({ ...base, INDEXNOW_KEY: "" }).INDEXNOW_KEY).toBeNull();
  });

  it("يقبل 8–128 محرفًا من الحروف والأرقام والشرطة فقط، ويرفض غيرها بلا تسريب القيمة", () => {
    expect(parseEnv({ ...base, INDEXNOW_KEY: KEY }).INDEXNOW_KEY).toBe(KEY);
    for (const bad of ["short", "has space 12345", "../etc/passwd", "a".repeat(129), "key_under"]) {
      expect(() => parseEnv({ ...base, INDEXNOW_KEY: bad })).toThrow(InvalidEnvError);
    }
    try {
      parseEnv({ ...base, INDEXNOW_KEY: "bad key value" });
    } catch (error) {
      expect(String(error)).toContain("INDEXNOW_KEY");
      expect(String(error)).not.toContain("bad key value");
    }
  });
});

describe("indexNowKeyPath (ملف المفتاح)", () => {
  it("يُخدَّم فقط والفهرسة مفتوحة والمفتاح بصيغته", () => {
    expect(indexNowKeyPath(true, KEY)).toBe(`/${KEY}.txt`);
    expect(indexNowKeyPath(false, KEY)).toBeNull();
    expect(indexNowKeyPath(true, undefined)).toBeNull();
    expect(indexNowKeyPath(true, "")).toBeNull();
    expect(indexNowKeyPath(true, "../secret")).toBeNull();
  });
});

describe("رموز التحقق", () => {
  it("اختيارية، وتُقرأ كما هي", () => {
    expect(parseEnv(base).SITE_VERIFICATION).toEqual({ google: null, bing: null, yandex: null });
    expect(
      parseEnv({
        ...base,
        GOOGLE_SITE_VERIFICATION: "abc_DEF-123",
        BING_SITE_VERIFICATION: "0123ABCD",
        YANDEX_SITE_VERIFICATION: "",
      }).SITE_VERIFICATION,
    ).toEqual({ google: "abc_DEF-123", bing: "0123ABCD", yandex: null });
  });

  it("وسم HTML كاملًا بدل الرمز وحده مرفوض", () => {
    expect(() =>
      parseEnv({ ...base, GOOGLE_SITE_VERIFICATION: '<meta name="google-site-verification">' }),
    ).toThrow(InvalidEnvError);
  });
});
