import { describe, expect, it } from "vitest";
import { InvalidEnvError, parseEnv } from "./parse-env";

const base = { NODE_ENV: "production", DATABASE_URL: "postgresql://u:p@localhost:5432/db" };
const SITE = "https://example.com";
/** قيمة بشكل المفتاح فقط، لا مفتاح حقيقي */
const SHAPED = `sk-ant-api03-${"x".repeat(40)}`;

describe("ANTHROPIC_API_KEY وEDITORIAL_MODEL (القرار 136)", () => {
  it("غياب المفتاح = الخط مطفأ، والفارغ كالغائب", () => {
    expect(parseEnv({ ...base, SITE_URL: SITE }).EDITORIAL).toEqual({ model: "live", apiKey: null });
    expect(parseEnv({ ...base, SITE_URL: SITE, ANTHROPIC_API_KEY: "" }).EDITORIAL.apiKey).toBeNull();
  });

  it("مفتاح بالشكل الصحيح يُقبل", () => {
    expect(parseEnv({ ...base, SITE_URL: SITE, ANTHROPIC_API_KEY: SHAPED }).EDITORIAL.apiKey).toBe(SHAPED);
  });

  it("شكل مرفوض يرفض الإقلاع ورسالته لا تحمل القيمة", () => {
    const bad = "not-a-key-but-a-secret-value-123";
    try {
      parseEnv({ ...base, SITE_URL: SITE, ANTHROPIC_API_KEY: bad });
      throw new Error("expected rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidEnvError);
      expect(String(error)).toContain("ANTHROPIC_API_KEY");
      expect(String(error)).not.toContain(bad);
    }
  });

  it("fake على عنوان الجهاز وحده", () => {
    expect(parseEnv({ ...base, SITE_URL: "http://127.0.0.1:3100", EDITORIAL_MODEL: "fake" }).EDITORIAL.model).toBe("fake");
    expect(() => parseEnv({ ...base, SITE_URL: SITE, EDITORIAL_MODEL: "fake" })).toThrow(InvalidEnvError);
  });
});
