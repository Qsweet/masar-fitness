import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { articleCover, COVERED_SLUGS } from "./article-covers";

const FILES = readdirSync(resolve(__dirname, "../assets/articles")).map((name) =>
  name.replace(/\.jpg$/, ""),
);

describe("أغلفة المقالات", () => {
  it("لكل ملف غلاف سطر باسم رابط مقاله، ولا سطر بلا ملف", () => {
    expect([...COVERED_SLUGS].sort()).toEqual([...FILES].sort());
  });

  it("نص بديل مختلف لكل غلاف بكل لغة", () => {
    for (const locale of ["ar", "en"] as const) {
      const alts = COVERED_SLUGS.map((slug) => articleCover(slug)?.alt[locale] ?? "");
      expect(alts.every((alt) => alt.length > 0)).toBe(true);
      expect(new Set(alts).size).toBe(alts.length);
    }
  });

  it("رابط بلا غلاف لا يُرجع شيئًا", () => {
    expect(articleCover("toString")).toBeUndefined();
  });
});
