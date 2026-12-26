import { describe, expect, it } from "vitest";
import { article, draft, TEST_REVIEWER, translation } from "@/test/blog-fixtures";
import { segmentUrls, sitemapIndex, SITEMAP_SEGMENTS, type SitemapInput } from "./entries";

const ORIGIN = "https://example.com";
const PLAN_CHANGED = new Date("2026-11-20T08:00:00.000Z");
const CONTENT_PUBLISHED = new Date("2026-11-25T10:30:00.000Z");

function input(overrides: Partial<SitemapInput> = {}): SitemapInput {
  return {
    origin: ORIGIN,
    plans: [{ slug: "one-year", modifiedAt: PLAN_CHANGED }],
    contentPublishedAt: null,
    articles: [],
    homeImages: [],
    ...overrides,
  };
}

function locs(urls: readonly { loc: string }[]): string[] {
  return urls.map((url) => url.loc);
}

function all(value: SitemapInput) {
  return SITEMAP_SEGMENTS.flatMap((segment) => segmentUrls(segment, value));
}

describe("قسم الصفحات", () => {
  it("الرئيسية والأداة والتجربة المجانية والخصوصية باللغتين وبدائلها المتبادلة", () => {
    const urls = segmentUrls("pages", input());
    expect(locs(urls)).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/en`,
      `${ORIGIN}/tools/cost-per-visit`,
      `${ORIGIN}/en/tools/cost-per-visit`,
      `${ORIGIN}/facilities`,
      `${ORIGIN}/en/facilities`,
      `${ORIGIN}/trial`,
      `${ORIGIN}/en/trial`,
      `${ORIGIN}/tools/fitness-assessment`,
      `${ORIGIN}/en/tools/fitness-assessment`,
      `${ORIGIN}/privacy`,
      `${ORIGIN}/en/privacy`,
    ]);
    expect(urls[0]?.alternates).toEqual({
      ar: `${ORIGIN}/`,
      en: `${ORIGIN}/en`,
      "x-default": `${ORIGIN}/`,
    });
  });

  it("lastmod حقيقي: الأحدث بين الكتالوج وآخر إصدار محتوى، والخصوصية بلا تاريخ", () => {
    const fromCatalog = segmentUrls("pages", input());
    expect(fromCatalog[0]?.lastmod).toBe(PLAN_CHANGED.toISOString());
    const fromContent = segmentUrls("pages", input({ contentPublishedAt: CONTENT_PUBLISHED }));
    expect(fromContent[0]?.lastmod).toBe(CONTENT_PUBLISHED.toISOString());
    expect(fromContent[2]?.lastmod).toBe(CONTENT_PUBLISHED.toISOString());
    expect(fromContent.filter((url) => url.loc.endsWith("/privacy"))).toEqual([
      expect.not.objectContaining({ lastmod: expect.anything() as unknown }),
      expect.not.objectContaining({ lastmod: expect.anything() as unknown }),
    ]);
  });

  it("متجر الشركاء فيها حين فيه عرض مفعّل فقط", () => {
    expect(locs(segmentUrls("pages", input())).some((loc) => loc.endsWith("/store"))).toBe(false);
    expect(locs(segmentUrls("pages", input({ storeOpen: true })))).toEqual(
      expect.arrayContaining([`${ORIGIN}/store`, `${ORIGIN}/en/store`]),
    );
  });

  it("بلا باقة ولا إصدار: لا lastmod مخترع", () => {
    const urls = segmentUrls("pages", input({ plans: [] }));
    expect(urls.every((url) => url.lastmod === undefined)).toBe(true);
  });

  it("صور النادي على الرئيسية وحدها", () => {
    const image = `${ORIGIN}/_next/static/media/pool.jpg`;
    const urls = segmentUrls("pages", input({ homeImages: [image] }));
    expect(urls.filter((url) => url.images !== undefined).map((url) => url.loc)).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/en`,
    ]);
    expect(urls[0]?.images).toEqual([image]);
  });
});

describe("قسم الاشتراكات", () => {
  it("القائمة ثم كل باقة معروضة باللغتين، وتاريخ الباقة آخر تغيير فيها", () => {
    const older = new Date("2026-10-01T00:00:00.000Z");
    const urls = segmentUrls(
      "memberships",
      input({
        plans: [
          { slug: "one-year", modifiedAt: PLAN_CHANGED },
          { slug: "one-month", modifiedAt: older },
        ],
      }),
    );
    expect(locs(urls)).toEqual([
      `${ORIGIN}/memberships`,
      `${ORIGIN}/en/memberships`,
      `${ORIGIN}/memberships/one-year`,
      `${ORIGIN}/en/memberships/one-year`,
      `${ORIGIN}/memberships/one-month`,
      `${ORIGIN}/en/memberships/one-month`,
    ]);
    expect(urls[0]?.lastmod).toBe(PLAN_CHANGED.toISOString());
    expect(urls[4]?.lastmod).toBe(older.toISOString());
  });
});

describe("قسم المدونة", () => {
  it("المسودات لا تظهر أبدًا، والمنشور بترجماته الحقيقية وتاريخ تحديثه", () => {
    const urls = segmentUrls(
      "blog",
      input({
        articles: [article({ slug: "live", updatedAt: "2026-11-12" }), draft({ slug: "secret" })],
      }),
    );
    expect(locs(urls).some((loc) => loc.includes("secret"))).toBe(false);
    expect(urls).toEqual([
      {
        loc: `${ORIGIN}/blog`,
        lastmod: "2026-11-12",
        alternates: { ar: `${ORIGIN}/blog`, "x-default": `${ORIGIN}/blog` },
      },
      {
        loc: `${ORIGIN}/blog/live`,
        lastmod: "2026-11-12",
        alternates: { ar: `${ORIGIN}/blog/live`, "x-default": `${ORIGIN}/blog/live` },
      },
    ]);
  });

  it("مقال بلغتين: رابطان ببدائل متبادلة", () => {
    const both = article({ translations: { ar: translation(), en: translation() } });
    const versions = segmentUrls("blog", input({ articles: [both] })).filter((url) =>
      url.loc.includes(both.slug),
    );
    expect(locs(versions)).toEqual([
      `${ORIGIN}/blog/${both.slug}`,
      `${ORIGIN}/en/blog/${both.slug}`,
    ]);
    expect(versions[0]?.alternates).toEqual(versions[1]?.alternates);
  });

  it("صفحات الأشخاص الظاهرين بلغاتهم، بلا تاريخ مخترع", () => {
    const arabicOnly = { ...TEST_REVIEWER, slug: "coach-ar", locales: ["ar"] as const };
    const urls = segmentUrls("blog", input({ people: [TEST_REVIEWER, arabicOnly] }));
    expect(locs(urls)).toEqual([
      `${ORIGIN}/team/test-reviewer`,
      `${ORIGIN}/en/team/test-reviewer`,
      `${ORIGIN}/team/coach-ar`,
    ]);
    expect(urls.every((url) => url.lastmod === undefined)).toBe(true);
  });

  it("مسودات فقط ⇒ قسم فارغ", () => {
    expect(segmentUrls("blog", input({ articles: [draft()] }))).toEqual([]);
  });
});

describe("فهرس الخرائط", () => {
  it("الأقسام غير الفارغة فقط، وتاريخ كل قسم أحدث ما فيه", () => {
    expect(sitemapIndex(input())).toEqual([
      { loc: `${ORIGIN}/sitemaps/pages.xml`, lastmod: PLAN_CHANGED.toISOString() },
      { loc: `${ORIGIN}/sitemaps/memberships.xml`, lastmod: PLAN_CHANGED.toISOString() },
    ]);
    const withBlog = sitemapIndex(input({ articles: [article({ updatedAt: "2026-11-27" })] }));
    expect(withBlog[2]).toEqual({ loc: `${ORIGIN}/sitemaps/blog.xml`, lastmod: "2026-11-27" });
  });

  it("قسم بلا تاريخ معروف يُذكر بلا lastmod", () => {
    expect(sitemapIndex(input({ plans: [] }))[0]).toEqual({ loc: `${ORIGIN}/sitemaps/pages.xml` });
  });
});

describe("ما لا يدخل أي خريطة", () => {
  it("لا رابط بمعامل، ولا لوحة تحكم، ولا llms.txt ولا خلاصة، مهما كانت المدخلات", () => {
    const urls = all(input({ plans: [{ slug: "admin", modifiedAt: PLAN_CHANGED }] }));
    const paths = urls.map((url) => new URL(url.loc).pathname);
    expect(urls.some((url) => url.loc.includes("?"))).toBe(false);
    expect(paths.some((path) => path === "/admin" || path.startsWith("/admin/"))).toBe(false);
    expect(paths.some((path) => /llms\.txt|feed\.xml|\/cart|\/checkout/u.test(path))).toBe(false);
  });

  it("كل رابط فريد، وكل بديل يشير إلى رابط موجود في الخرائط (تبادلية)", () => {
    const urls = all(input({ articles: [article()] }));
    const known = new Set(locs(urls));
    expect(known.size).toBe(urls.length);
    for (const url of urls) {
      expect(Object.values(url.alternates)).toContain(url.loc);
      for (const href of Object.values(url.alternates)) {
        expect(known.has(href)).toBe(true);
      }
    }
  });
});
