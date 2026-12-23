import { describe, expect, it } from "vitest";
import { article, TEST_REVIEWER, translation, without } from "@/test/blog-fixtures";
import type { JsonObject } from "./json-ld";
import { articleGraph, type SiteIdentity } from "./structured-data";

/**
 * الأشخاص الحقيقيون في بيانات المقال (القرار 123): المؤلف `Person` بمعرّف صفحته حين يوجد، وإلا فالنادي
 * كما كان؛ و`reviewedBy` للمنشور بمراجع ظاهر وحده.
 */
const IDENTITY: SiteIdentity = {
  origin: "https://example.com",
  locale: "ar",
  clubName: "النادي",
  logoUrl: "https://example.com/logo.png",
};

const PAGE = { imageUrl: "https://example.com/pool.jpg", section: "التمرين" };

const CRUMBS = [
  { name: "الرئيسية", path: "/" },
  { name: "المدونة", path: "/blog" },
];

function byType(data: JsonObject, type: string): JsonObject {
  const node = (data["@graph"] as JsonObject[]).find((item) => item["@type"] === type);
  if (node === undefined) {
    throw new Error(`no ${type}`);
  }
  return node;
}

describe("articleGraph: المؤلف والمراجع", () => {
  it("المؤلف شخص حقيقي حين يوجد، بمعرّف صفحته؛ وإلا فالنادي", () => {
    const authored = articleGraph(IDENTITY, {
      article: article({ author: TEST_REVIEWER }),
      translation: translation(),
      crumbs: CRUMBS,
      ...PAGE,
    });
    const posting = byType(authored, "WebPage").mainEntity as JsonObject;
    expect(posting.author).toMatchObject({
      "@type": "Person",
      "@id": "https://example.com/team/test-reviewer#person",
    });
    const english = articleGraph(
      { ...IDENTITY, locale: "en" },
      {
        article: article({ author: TEST_REVIEWER }),
        translation: translation(),
        crumbs: CRUMBS,
        ...PAGE,
      },
    );
    const author = (byType(english, "WebPage").mainEntity as JsonObject).author as JsonObject;
    expect(author).toMatchObject({
      name: "Test Reviewer",
      url: "https://example.com/en/team/test-reviewer",
    });
  });

  it("المنشور بلا مراجع ظاهر: لا reviewedBy", () => {
    const data = articleGraph(IDENTITY, {
      article: without(article(), "reviewer"),
      translation: translation(),
      crumbs: CRUMBS,
      ...PAGE,
    });
    expect(byType(data, "WebPage")).not.toHaveProperty("reviewedBy");
  });
});
