import { describe, expect, it } from "vitest";
import { legacyAsArticles } from "@/test/legacy-articles";
import { ar } from "@/i18n/dictionaries/ar";
import { en } from "@/i18n/dictionaries/en";
import { lintArticle, lintTree } from "./copy-lint";

describe("تدقيق النصوص الحقيقية", () => {
  it("القاموس العربي بلا مخالفات", () => {
    expect(lintTree(ar, "ar")).toEqual([]);
  });

  it("القاموس الإنجليزي بلا مخالفات", () => {
    expect(lintTree(en, "en")).toEqual([]);
  });

  it("المقالات المنقولة إلى القاعدة بلا مخالفات", () => {
    expect(legacyAsArticles().flatMap(lintArticle)).toEqual([]);
  });
});
