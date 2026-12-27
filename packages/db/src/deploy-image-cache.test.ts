import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DOCKERFILE = readFileSync(new URL("../../../deploy/Dockerfile", import.meta.url), "utf8");

describe("ذاكرة الصور المصغّرة في صورة الموقع (القرار 205)", () => {
  it("مجلدها لمستخدم التشغيل قبل التبديل إليه", () => {
    const owned = DOCKERFILE.indexOf("chown node:node apps/web/.next/cache/images");
    expect(owned).toBeGreaterThan(DOCKERFILE.indexOf("pnpm build"));
    expect(owned).toBeLessThan(DOCKERFILE.indexOf("USER node"));
  });
});
