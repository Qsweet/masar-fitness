import { describe, expect, it } from "vitest";
import type { JsonObject } from "./json-ld";
import type { SiteIdentity } from "./structured-data";
import { pageGraph, serviceNode, type PageInput } from "./structured-data-pages";

const IDENTITY: SiteIdentity = {
  origin: "https://example.com",
  locale: "ar",
  clubName: "النادي",
  logoUrl: "https://example.com/logo.png",
};
const PAGE: PageInput = {
  path: "/programs/rehab",
  title: "التأهيل الرياضي",
  description: "وصف",
  crumbs: [{ name: "الرئيسية", path: "/" }],
};

function byType(data: JsonObject, type: string): JsonObject | undefined {
  return (data["@graph"] as JsonObject[]).find((node) => node["@type"] === type);
}

describe("serviceNode (صفحات الخدمات)", () => {
  it("مقدّمها النادي نفسه بمعرّفه ومنطقتها بريدة، بلا سعر ولا تقييم ولا نوع طبي", () => {
    const service = { path: "/programs/rehab", name: "التأهيل الرياضي", description: "وصف" };
    const node = serviceNode(IDENTITY, service, "بريدة");
    const data = pageGraph(IDENTITY, PAGE, [node]);
    expect(byType(data, "WebPage")?.mainEntity).toEqual({
      "@id": "https://example.com/programs/rehab#service",
    });
    expect(byType(data, "Service")).toMatchObject({
      provider: { "@type": "ExerciseGym", "@id": "https://example.com/#gym" },
      areaServed: { "@type": "City", name: "بريدة" },
    });
    expect(JSON.stringify(data)).not.toMatch(/Offer|Rating|Review|Medical|Physio/);
  });
});
