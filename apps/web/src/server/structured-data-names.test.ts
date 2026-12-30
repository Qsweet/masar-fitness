import { describe, expect, it } from "vitest";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import type { JsonObject } from "./json-ld";
import { homeGraph } from "./structured-data";

function node(data: JsonObject, type: string): JsonObject | undefined {
  return (data["@graph"] as JsonObject[]).find((item) => item["@type"] === type);
}

describe("أسماء النادي في البيانات المنظَّمة", () => {
  it("أسماء النادي الأخرى واحدة للجهة والنادي والموقع، بلا الاسم الظاهر نفسه", () => {
    const named = homeGraph(
      {
        origin: "https://example.com",
        locale: "ar",
        clubName: "مسار الأبطال الرياضي",
        logoUrl: "https://example.com/logo.png",
      },
      {
        description: "وصف",
        imageUrls: [],
        club: { settings: SITE_SETTING_DEFAULTS, today: "2026-12-30" },
        faq: [],
      },
    );
    const names = node(named, "Organization")?.alternateName;
    expect(names).toContain("Masters Way");
    expect(names).not.toContain("مسار الأبطال الرياضي");
    expect(node(named, "ExerciseGym")?.alternateName).toEqual(names);
    expect(node(named, "WebSite")?.alternateName).toEqual(names);
  });
});
