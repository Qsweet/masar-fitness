import { expect, test } from "@playwright/test";
import { crawl, jsonLdNodes, readSitemaps, type Crawl, type PageFacts } from "./quality-support";

/**
 * بوابات البحث على الموقع كما يرسله الخادم (القرار 109)، في مشروع `quality-1440` وحده (النص لا يتغير
 * بالمقاس): الخرائط ↔ الصفحات، والروابط الداخلية، والبيانات المنظَّمة لكل نوع صفحة، والعنوان والوصف.
 * يعمل بعد `public-text` والمحدِّد وقبل كل مشروع ينشر باقات اختبار، فالموقع ثابت أثناءه.
 */
test.skip(({ viewport }) => viewport?.width !== 1440, "مرة واحدة: لا يتغير بالمقاس");

const BLOG = /^\/(?:en\/)?blog(?:\/|$)/;
const PLAN = /^\/(?:en\/)?memberships\/[^/]+$/;
const MAX_DESCRIPTION = 200;

/** نوع الصفحة ← الأنواع التي يجب أن تحملها بياناتها المنظَّمة. */
const REQUIRED_TYPES: readonly (readonly [RegExp, readonly string[]])[] = [
  [/^\/(?:en)?$/, ["Organization", "ExerciseGym", "WebSite"]],
  [/^\/(?:en\/)?memberships$/, ["CollectionPage", "ItemList", "BreadcrumbList"]],
  [PLAN, ["WebPage", "Product", "Offer", "BreadcrumbList"]],
  [/^\/(?:en\/)?tools\/(?:cost-per-visit|fitness-assessment)$/, ["WebPage", "BreadcrumbList"]],
  [/^\/(?:en\/)?trial$/, ["WebPage", "BreadcrumbList"]],
  [/^\/(?:en\/)?privacy$/, ["WebPage", "BreadcrumbList"]],
  [/^\/(?:en\/)?facilities$/, ["WebPage", "BreadcrumbList"]],
  [/^\/(?:en\/)?location$/, ["WebPage", "ExerciseGym", "BreadcrumbList"]],
  [/^\/(?:en\/)?programs\/[^/]+$/, ["WebPage", "Service", "BreadcrumbList"]],
  [/^\/(?:en\/)?blog$/, ["CollectionPage", "ItemList", "BreadcrumbList"]],
  [/^\/(?:en\/)?blog\/[^/]+$/, ["WebPage", "BlogPosting", "BreadcrumbList"]],
];

function pathOf(url: string): string {
  return new URL(url).pathname;
}

function typesOf(page: PageFacts): string[] {
  return jsonLdNodes(page.jsonLd).flatMap((node) =>
    typeof node["@type"] === "string" ? [node["@type"]] : [],
  );
}

/** معرّفات مشار إليها (كائن فيه @id وحده) بلا عقدة تعلنها في الصفحة نفسها. */
function danglingIds(page: PageFacts): string[] {
  const nodes = jsonLdNodes(page.jsonLd);
  const declared = new Set(
    nodes.filter((node) => "@type" in node).map((node) => String(node["@id"])),
  );
  return nodes
    .filter((node) => Object.keys(node).length === 1 && typeof node["@id"] === "string")
    .map((node) => String(node["@id"]))
    .filter((id) => !declared.has(id));
}

let origin: string;
let site: Crawl;
let sitemap: Awaited<ReturnType<typeof readSitemaps>>;

test.beforeAll(async ({ playwright, baseURL }) => {
  origin = baseURL ?? "";
  const request = await playwright.request.newContext({ baseURL: origin });
  sitemap = await readSitemaps(request);
  site = await crawl(request, origin, [`${origin}/`, ...sitemap.entries.map((entry) => entry.loc)]);
  await request.dispose();
});

test("الخريطة: فهرس بأقسامه، وكل رابط فيها 200 برابط معتمد ذاتي وبدائل مطابقة للصفحة", () => {
  expect(sitemap.segments).toEqual([
    `${origin}/sitemaps/pages.xml`,
    `${origin}/sitemaps/memberships.xml`,
  ]);
  const locs = sitemap.entries.map((entry) => entry.loc);
  expect(new Set(locs).size).toBe(locs.length);
  for (const entry of sitemap.entries) {
    const page = site.pages.find((candidate) => candidate.url === entry.loc);
    expect(page, `${entry.loc} ليست صفحة 200`).toBeDefined();
    expect(page?.canonical, entry.loc).toBe(entry.loc);
    expect(page?.alternates, entry.loc).toEqual(entry.alternates);
    expect(page?.metaNoindex, entry.loc).toBe(false);
    // تبادلية: كل بديل موجود في الخريطة ويذكر البدائل نفسها
    for (const href of Object.values(entry.alternates)) {
      const twin = sitemap.entries.find((candidate) => candidate.loc === href);
      expect(twin?.alternates, `${entry.loc} ← ${href}`).toEqual(entry.alternates);
    }
  }
});

test("الخريطة ↔ الصفحات: كل صفحة موصولة قابلة للفهرسة موجودة في الخريطة، ولا شيء فيها غير موصول", () => {
  const locs = new Set(sitemap.entries.map((entry) => entry.loc));
  // المدونة على المعاينة تعرض مسودات (غير منشورة فلا خريطة لها)، وعلى الرسمي فهرسها 404 بلا منشور
  const indexable = site.pages
    .filter((page) => !page.metaNoindex && page.canonical === page.url)
    .filter((page) => !BLOG.test(pathOf(page.url)))
    .map((page) => page.url);
  expect(indexable.filter((url) => !locs.has(url))).toEqual([]);
  const linked = new Set(site.pages.flatMap((page) => page.internalLinks));
  expect([...locs].filter((loc) => !linked.has(loc))).toEqual([]);
});

test("لا رابط داخلي مكسور ولا محوَّل في أي صفحة عامة", () => {
  expect(site.pages.length).toBeGreaterThan(sitemap.entries.length);
  expect(site.broken).toEqual([]);
});

test("بيانات منظَّمة لكل نوع صفحة: الأنواع المطلوبة حاضرة وكل معرّف مشار إليه معلن", () => {
  for (const [pattern, required] of REQUIRED_TYPES) {
    const pages = site.pages.filter((page) => pattern.test(pathOf(page.url)));
    expect(pages.length, `لا صفحة تطابق ${String(pattern)}`).toBeGreaterThan(0);
    for (const page of pages) {
      expect(typesOf(page), page.url).toEqual(expect.arrayContaining([...required]));
      expect(danglingIds(page), page.url).toEqual([]);
    }
  }
  for (const page of site.pages) {
    const types = typesOf(page);
    expect(types, `${page.url}: لا تقييم ولا آراء`).not.toContain("AggregateRating");
    expect(types, page.url).not.toContain("Review");
  }
});

test("صفحة الباقة: سعر العرض في JSON-LD هو السعر الظاهر في الصفحة، بعملة SAR", async ({ page }) => {
  const plans = site.pages.filter((candidate) => PLAN.test(pathOf(candidate.url)));
  expect(plans.length).toBeGreaterThan(1);
  for (const plan of plans) {
    const offer = jsonLdNodes(plan.jsonLd).find((node) => node["@type"] === "Offer");
    expect(offer?.priceCurrency, plan.url).toBe("SAR");
    expect(offer?.availability, plan.url).toBe("https://schema.org/InStock");
    expect(String(offer?.price), plan.url).toMatch(/^\d+\.\d{2}$/);
    const shown = new Intl.NumberFormat("en-US").format(Number(offer?.price));
    await page.goto(plan.url);
    await expect(page.locator("main"), plan.url).toContainText(shown);
  }
});

test("عنوان ووصف فريدان لكل رابط في الخريطة، ووصف ضمن الحد، وعنوان h1 واحد", () => {
  const listed = sitemap.entries.map((entry) => {
    const found = site.pages.find((candidate) => candidate.url === entry.loc);
    if (found === undefined) {
      throw new Error(`${entry.loc} ليست صفحة 200`);
    }
    return found;
  });
  for (const key of ["title", "description"] as const) {
    const values = listed.map((item) => item[key]);
    expect(
      values.every((value) => value !== undefined && value !== ""),
      key,
    ).toBe(true);
    expect(new Set(values).size, `${key} مكرر`).toBe(values.length);
  }
  for (const item of listed) {
    expect(Array.from(item.description ?? "").length, item.url).toBeLessThanOrEqual(
      MAX_DESCRIPTION,
    );
    expect(item.h1Count, item.url).toBe(1);
  }
});
