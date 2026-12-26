import { money } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { TEST_REVIEWER } from "@/test/blog-fixtures";
import { testPlan } from "@/test/plan-fixtures";
import type { JsonObject } from "./json-ld";
import type { SiteIdentity } from "./structured-data";
import {
  blogIndexGraph,
  membershipsGraph,
  pageGraph,
  personGraph,
  planGraph,
  serviceNode,
  type PageInput,
} from "./structured-data-pages";

/**
 * الحقول مقابل وثائق Google (قراءة 2026-11-28):
 * - breadcrumb: BreadcrumbList.itemListElement، ولكل ListItem: position وname وitem.
 * - product-snippet: Product.name وoffers مطلوبان؛ Offer.price مطلوب، وpriceCurrency وavailability موصى بهما.
 * - carousel (صفحة ملخص): ListItem.position وurl، والروابط فريدة.
 */
const IDENTITY: SiteIdentity = {
  origin: "https://example.com",
  locale: "ar",
  clubName: "النادي",
  logoUrl: "https://example.com/logo.png",
};
const EN: SiteIdentity = { ...IDENTITY, locale: "en" };

const HOME = { name: "الرئيسية", path: "/" };
const MEMBERSHIPS: PageInput = {
  path: "/memberships",
  title: "الاشتراكات",
  description: "وصف الاشتراكات",
  crumbs: [HOME, { name: "الاشتراكات", path: "/memberships" }],
};
const PLAN = testPlan();
const PLAN_PAGE: PageInput = {
  path: "/memberships/one-year",
  title: "اشتراك 12 شهرًا",
  description: "وصف الباقة",
  crumbs: [...MEMBERSHIPS.crumbs, { name: "12 شهرًا", path: "/memberships/one-year" }],
};
const IMAGE = "https://example.com/_next/static/media/bench-row.jpg";

function graph(data: JsonObject): JsonObject[] {
  return data["@graph"] as JsonObject[];
}

function byType(data: JsonObject, type: string): JsonObject {
  const node = graph(data).find((item) => item["@type"] === type);
  if (node === undefined) {
    throw new Error(`no ${type}`);
  }
  return node;
}

/** المعرّفات المعلنة (عقدة بـ@type) والمشار إليها (كائن فيه @id وحده) في الرسم كله. */
function nodeIds(value: unknown, found = { declared: [] as string[], referenced: [] as string[] }) {
  if (Array.isArray(value)) {
    for (const item of value) {
      nodeIds(item, found);
    }
  } else if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value);
    const id = (value as JsonObject)["@id"];
    if (typeof id === "string") {
      (entries.length === 1 ? found.referenced : found.declared).push(id);
    }
    for (const [, item] of entries) {
      nodeIds(item, found);
    }
  }
  return found;
}

function expectResolved(data: JsonObject): void {
  const { declared, referenced } = nodeIds(data);
  expect(referenced.length).toBeGreaterThan(0);
  for (const id of referenced) {
    expect(declared).toContain(id);
  }
}

/** متطلبات Google لمسار التنقل: عناصر مرتبة من 1، لكل منها اسم ورابط مطلق. */
function expectValidBreadcrumb(data: JsonObject, names: readonly string[]): void {
  const items = byType(data, "BreadcrumbList").itemListElement as JsonObject[];
  expect(items.map((item) => item.name)).toEqual(names);
  items.forEach((item, index) => {
    expect(item["@type"]).toBe("ListItem");
    expect(item.position).toBe(index + 1);
    expect(item.item).toEqual(expect.stringMatching(/^https:\/\/example\.com\//u));
  });
}

describe("pageGraph (الأداة والخصوصية)", () => {
  const page: PageInput = {
    path: "/tools/cost-per-visit",
    title: "حاسبة",
    description: "وصف",
    crumbs: [HOME, { name: "حاسبة", path: "/tools/cost-per-visit" }],
  };
  const data = pageGraph(IDENTITY, page);

  it("WebPage جزء من الموقع، بمسار تنقله، وكل معرّف مشار إليه معلن في الرسم", () => {
    expect(graph(data).map((node) => node["@type"])).toEqual([
      "WebPage",
      "WebSite",
      "Organization",
      "BreadcrumbList",
    ]);
    expect(byType(data, "WebPage")).toMatchObject({
      "@id": "https://example.com/tools/cost-per-visit#webpage",
      url: "https://example.com/tools/cost-per-visit",
      name: "حاسبة",
      inLanguage: "ar",
      isPartOf: { "@id": "https://example.com/#website" },
    });
    expectResolved(data);
    expectValidBreadcrumb(data, ["الرئيسية", "حاسبة"]);
  });

  it("الإنجليزية: الروابط كلها ببادئة ‎/en", () => {
    const english = pageGraph(EN, page);
    expect(byType(english, "WebPage").url).toBe("https://example.com/en/tools/cost-per-visit");
    const items = byType(english, "BreadcrumbList").itemListElement as JsonObject[];
    expect(items.map((item) => item.item)).toEqual([
      "https://example.com/en",
      "https://example.com/en/tools/cost-per-visit",
    ]);
  });
});

describe("serviceNode (صفحات الخدمات)", () => {
  it("مقدّمها النادي نفسه بمعرّفه ومنطقتها بريدة، بلا سعر ولا تقييم ولا نوع طبي", () => {
    const service = { path: "/programs/rehab", name: "التأهيل الرياضي", description: "وصف" };
    const node = serviceNode(IDENTITY, service, "بريدة");
    const data = pageGraph(IDENTITY, { ...MEMBERSHIPS, path: service.path }, [node]);
    expect(byType(data, "WebPage").mainEntity).toEqual({
      "@id": "https://example.com/programs/rehab#service",
    });
    expect(byType(data, "Service")).toMatchObject({
      provider: { "@type": "ExerciseGym", "@id": "https://example.com/#gym" },
      areaServed: { "@type": "City", name: "بريدة" },
    });
    expect(JSON.stringify(data)).not.toMatch(/Offer|Rating|Review|Medical|Physio/);
  });
});

describe("membershipsGraph", () => {
  const plans = [PLAN, testPlan({ slug: "one-month", name: { ar: "شهر", en: "Month" } })];
  const data = membershipsGraph(IDENTITY, MEMBERSHIPS, plans);

  it("CollectionPage كيانها ItemList بترتيب العرض، وكل عنصر بموضعه ورابط صفحته الفريد", () => {
    const list = byType(data, "CollectionPage").mainEntity as JsonObject;
    expect(list["@type"]).toBe("ItemList");
    expect(list.numberOfItems).toBe(2);
    expect(list.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        name: "12 شهرًا + شهران مجانًا",
        url: "https://example.com/memberships/one-year",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "شهر",
        url: "https://example.com/memberships/one-month",
      },
    ]);
    expectResolved(data);
    expectValidBreadcrumb(data, ["الرئيسية", "الاشتراكات"]);
  });

  it("تذكرة اليوم Offer بسعرها ومدتها بالأيام، خارج قائمة الباقات، وبلا تذاكر لا يتغير شيء", () => {
    const pass = {
      slug: "day-pass",
      name: { ar: "تذكرة يوم", en: "Day pass" },
      summary: { ar: "", en: "" },
      price: money(11_500),
      paidDays: 1,
      startRule: "on_payment" as const,
      benefits: [],
    };
    const graph = membershipsGraph(IDENTITY, MEMBERSHIPS, plans, [], [pass]);
    expect(byType(graph, "Offer")).toMatchObject({
      "@id": "https://example.com/memberships#pass-day-pass",
      name: "تذكرة يوم",
      url: "https://example.com/memberships#passes",
      price: "115.00",
      priceCurrency: "SAR",
      eligibleDuration: { "@type": "QuantitativeValue", value: 1, unitCode: "DAY" },
    });
    expect((byType(graph, "CollectionPage").mainEntity as JsonObject).numberOfItems).toBe(2);
    expect(membershipsGraph(IDENTITY, MEMBERSHIPS, plans, [], [])).toEqual(data);
  });

  it("بلا باقات: قائمة فارغة صريحة لا عناصر مخترعة", () => {
    const list = byType(membershipsGraph(IDENTITY, MEMBERSHIPS, []), "CollectionPage")
      .mainEntity as JsonObject;
    expect(list).toMatchObject({ numberOfItems: 0, itemListElement: [] });
  });

  it("عرض الواجهة Offer بسعره الحقيقي ونهايته الحقيقية، وبلا نهاية بلا priceValidUntil", () => {
    const offer = {
      id: "o1",
      name: "عرض الشتاء",
      planSlug: "one-year",
      planName: "سنوي",
      total: money(399_900),
      validUntil: "2026-12-05",
    };
    const graph = membershipsGraph(IDENTITY, MEMBERSHIPS, plans, [
      offer,
      { ...offer, id: "o2", validUntil: null },
    ]);
    const offers = (graph["@graph"] as JsonObject[]).filter((node) => node["@type"] === "Offer");
    expect(offers[0]).toMatchObject({
      price: "3999.00",
      priceCurrency: "SAR",
      priceValidUntil: "2026-12-05",
      itemOffered: { "@type": "Product", url: "https://example.com/memberships/one-year" },
    });
    expect(offers[1]).not.toHaveProperty("priceValidUntil");
    expectResolved(graph);
  });
});

describe("planGraph", () => {
  const data = planGraph(IDENTITY, { page: PLAN_PAGE, plan: PLAN, imageUrl: IMAGE });
  const product = byType(data, "WebPage").mainEntity as JsonObject;
  const offer = product.offers as JsonObject;

  it("Product بحقوله المطلوبة (name وoffers) وصورته ووصفه", () => {
    expect(product).toMatchObject({
      "@type": "Product",
      "@id": "https://example.com/memberships/one-year#product",
      name: "12 شهرًا + شهران مجانًا",
      description: "سنة كاملة وشهران فوقها.",
      image: IMAGE,
    });
    expect(product.offers).toBeDefined();
  });

  it("Offer: السعر من الهللات نصًّا عشريًا، والعملة SAR، والتوفر، ورابط الصفحة", () => {
    expect(offer).toMatchObject({
      "@type": "Offer",
      url: "https://example.com/memberships/one-year",
      price: "1499.00",
      priceCurrency: "SAR",
      availability: "https://schema.org/InStock",
    });
    expect(offer.seller).toEqual({ "@id": "https://example.com/#organization" });
    expect(byType(data, "Organization").name).toBe("النادي");
  });

  it("الهللات تبقى صحيحة: 149950 ← «1499.50»، ولا رقم عشري عائم", () => {
    const odd = planGraph(IDENTITY, {
      page: PLAN_PAGE,
      plan: testPlan({ price: money(149_950) }),
      imageUrl: IMAGE,
    });
    const price = ((byType(odd, "WebPage").mainEntity as JsonObject).offers as JsonObject).price;
    expect(price).toBe("1499.50");
    expect(typeof price).toBe("string");
  });

  it("لا تقييم ولا آراء مخترعة، ولا تاريخ انتهاء سعر غير معلن", () => {
    for (const key of ["aggregateRating", "review"]) {
      expect(product).not.toHaveProperty(key);
    }
    expect(offer).not.toHaveProperty("priceValidUntil");
  });

  it("مسار التنقل عبر الاشتراكات، والمعرّفات كلها معلنة", () => {
    expectValidBreadcrumb(data, ["الرئيسية", "الاشتراكات", "12 شهرًا"]);
    expectResolved(data);
  });

  it("الإنجليزية: الاسم والوصف والروابط بلغتها", () => {
    const english = planGraph(EN, { page: PLAN_PAGE, plan: PLAN, imageUrl: IMAGE });
    const item = byType(english, "WebPage").mainEntity as JsonObject;
    expect(item.name).toBe("12 months + 2 free");
    expect((item.offers as JsonObject).url).toBe("https://example.com/en/memberships/one-year");
  });
});

describe("blogIndexGraph", () => {
  it("قائمة المقالات الظاهرة بروابطها", () => {
    const data = blogIndexGraph(
      IDENTITY,
      {
        path: "/blog",
        title: "المدونة",
        description: "وصف",
        crumbs: [HOME, { name: "المدونة", path: "/blog" }],
      },
      [{ slug: "a", title: "مقال" }],
    );
    const list = byType(data, "CollectionPage").mainEntity as JsonObject;
    expect(list.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "مقال", url: "https://example.com/blog/a" },
    ]);
    expectResolved(data);
    expectValidBreadcrumb(data, ["الرئيسية", "المدونة"]);
  });
});

describe("personGraph (صفحة الشخص)", () => {
  it("ProfilePage كيانها Person بمعرّفه الذي تشير إليه المقالات", () => {
    const page = {
      path: "/team/test-reviewer",
      title: "مراجع الاختبار",
      description: "مدرب",
      crumbs: [HOME, { name: "مراجع الاختبار", path: "/team/test-reviewer" }],
    };
    const data = personGraph(IDENTITY, page, TEST_REVIEWER);
    const profile = byType(data, "ProfilePage");
    expect(profile.mainEntity).toMatchObject({
      "@type": "Person",
      "@id": "https://example.com/team/test-reviewer#person",
      name: "مراجع الاختبار",
      jobTitle: "مدرب",
    });
    expectResolved(data);
    expectValidBreadcrumb(data, ["الرئيسية", "مراجع الاختبار"]);
  });

  it("بلا مؤهل مكتوب: لا hasCredential", () => {
    const bare = { ...TEST_REVIEWER, credential: { ar: "", en: "" } };
    const data = personGraph(
      IDENTITY,
      { path: "/team/x", title: "س", description: "ص", crumbs: [HOME] },
      bare,
    );
    expect(byType(data, "ProfilePage").mainEntity).not.toHaveProperty("hasCredential");
  });
});
