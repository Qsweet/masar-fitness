import { money } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { testPlan } from "@/test/plan-fixtures";
import type { JsonObject } from "./json-ld";
import { planMetadataText } from "./plan-metadata";
import { planGraph, type PageInput } from "./structured-data-pages";

/** القرار 167: `Offer.price` هو السعر المحصَّل، و`priceValidUntil` آخر يوم يسري فيه العرض التلقائي. */
const IDENTITY = {
  origin: "https://example.com",
  locale: "ar" as const,
  clubName: "النادي",
  logoUrl: "https://example.com/logo.png",
};
const PAGE: PageInput = {
  path: "/memberships/one-year",
  title: "اشتراك",
  description: "وصف",
  crumbs: [{ name: "الرئيسية", path: "/" }],
};

function offerOf(endsAt: Date | null | undefined): JsonObject {
  const plan = testPlan({
    price: money(119_920),
    ...(endsAt === undefined
      ? {}
      : {
          discount: {
            listPrice: money(149_900),
            promotionName: { ar: "عرض", en: "Offer" },
            endsAt,
          },
        }),
  });
  const data = planGraph(IDENTITY, { page: PAGE, plan, imageUrl: "https://example.com/a.jpg" });
  const page = (data["@graph"] as JsonObject[]).find((node) => node["@type"] === "WebPage");
  return (page?.mainEntity as JsonObject).offers as JsonObject;
}

describe("planGraph مع عرض تلقائي", () => {
  it("السعر المحصَّل، وآخر يوم يسري فيه على تقويم الرياض", () => {
    // ينتهي 6 يناير 00:00 بتوقيت الرياض: آخر يوم يسري فيه 5 يناير
    const offer = offerOf(new Date("2027-01-05T21:00:00Z"));
    expect(offer).toMatchObject({ price: "1199.20", priceValidUntil: "2027-01-05" });
    expect(offerOf(new Date("2027-01-05T18:00:00Z")).priceValidUntil).toBe("2027-01-05");
  });

  it("عرض بلا نهاية أو بلا عرض: لا `priceValidUntil`، ولا `aggregateRating` أبدًا", () => {
    expect(offerOf(null)).not.toHaveProperty("priceValidUntil");
    expect(offerOf(undefined)).not.toHaveProperty("priceValidUntil");
    expect(JSON.stringify(offerOf(null))).not.toContain("aggregateRating");
  });
});

describe("وصف صفحة الباقة مع عرض تلقائي", () => {
  it("يحمل سعر القائمة لا سعر العرض: الوصف يبقى في نتائج البحث بعد نهاية العرض", () => {
    const discount = {
      listPrice: money(149_900),
      promotionName: { ar: "عرض", en: "Offer" },
      endsAt: new Date("2027-01-05T18:00:00Z"),
    };
    const offered = planMetadataText(testPlan({ price: money(119_920), discount }), "ar", "النادي");
    const plain = planMetadataText(testPlan({ price: money(149_900) }), "ar", "النادي");
    expect(offered.description).toBe(plain.description);
    expect(offered.description).toContain("1,499");
    expect(offered.description).not.toContain("1,199");
  });
});
