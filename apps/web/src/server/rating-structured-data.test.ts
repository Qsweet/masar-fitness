import { describe, expect, it } from "vitest";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { testPlan } from "@/test/plan-fixtures";
import { gymFacts } from "./club-structured-data";
import { homeGraph, type SiteIdentity } from "./structured-data";
import { membershipsGraph } from "./structured-data-pages";

const IDENTITY: SiteIdentity = {
  origin: "https://example.com",
  locale: "ar",
  clubName: "مسار الأبطال الرياضي",
  logoUrl: "https://example.com/logo.png",
};
const MAP = "https://maps.app.goo.gl/YBbFEXF2StKmbn137";
const D = SITE_SETTING_DEFAULTS;
/** التقييم ظاهر بكل مفاتيحه: السطر والشارة معًا. */
const SHOWN = {
  ...D,
  "club.rating": {
    showLine: true,
    show: true,
    value: "4.5",
    count: "1903",
    asOf: "2026-12-25",
  },
};

/**
 * القرار 165: تقييم Google سطر ظاهر برابط مصدره وحده. تقييم يعلنه النشاط المحلي عن نفسه غير مؤهَّل في
 * إرشادات Google، فلا `aggregateRating` ولا `Review` في أي بيانات منظَّمة، مهما فعّل المالك.
 */
describe("البيانات المنظَّمة وتقييم Google", () => {
  const home = homeGraph(IDENTITY, {
    description: "وصف",
    imageUrls: ["https://example.com/a.jpg"],
    club: { settings: SHOWN, today: "2027-01-01" },
    faq: [],
  });
  const memberships = membershipsGraph(
    IDENTITY,
    {
      path: "/memberships",
      title: "الاشتراكات",
      description: "وصف",
      crumbs: [{ name: "الرئيسية", path: "/" }],
    },
    [testPlan()],
    [],
  );

  it("لا aggregateRating ولا Review ولا قيمة التقييم وعدده في الرئيسية ولا الاشتراكات", () => {
    for (const data of [home, memberships]) {
      const text = JSON.stringify(data);
      expect(text).not.toMatch(
        /aggregateRating|AggregateRating|ratingValue|reviewCount|ratingCount/,
      );
      expect(text).not.toMatch(/"@type":"Review"|"review"\s*:/);
      expect(text).not.toContain("1903");
      expect(text).not.toContain("1,903");
    }
  });

  it("ملف النادي على Google في sameAs بعد الحسابات، مرة واحدة", () => {
    const facts = gymFacts({ settings: SHOWN, today: "2027-01-01" }, "ar");
    expect(facts.sameAs).toEqual([
      "https://www.instagram.com/Mmastersway",
      "https://x.com/mmastersway",
      "https://www.snapchat.com/add/Mmastersway",
      "https://www.tiktok.com/@Mmastersway",
      MAP,
    ]);
    expect(facts.hasMap).toBe(MAP);
  });
});
