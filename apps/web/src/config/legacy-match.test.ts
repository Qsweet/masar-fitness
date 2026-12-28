import { describe, expect, it } from "vitest";
import { matchLegacy, pickTarget } from "./legacy-match";
import {
  LEGACY_FALLBACKS,
  LEGACY_PATHS,
  LEGACY_REDIRECTS,
  LEGACY_SLUG_PAGES,
  type LegacyRedirect,
} from "./legacy-redirects";
import { LEGAL_ROUTES, ROUTES, STATIC_PATHS } from "./routes";
import { LEGACY_TAIL_PATTERN } from "./legacy-tail";

/**
 * خريطة التحويل (docs/research/OLD_SITE_GAP.md §ج.2): اختبار لكل سطر في الجدول بصيغ رابطه في سلة، ثم
 * الروابط القديمة المعروفة بنصها الحرفي. الروابط مرمّزة كما يرسلها المتصفح.
 */
const SLUG = "اسم-عربي-في-بريدة";

function legacyUrl(row: LegacyRedirect): string {
  const suffix = {
    product: `/${SLUG}/p${row.id}`,
    page: `/${SLUG}/page-${row.id}`,
    category: `/${SLUG}/c${row.id}`,
    article: `/blog/${SLUG}/a-${row.id}`,
    tag: `/${SLUG}/tag-${row.id}`,
  }[row.kind];
  return encodeURI(suffix);
}

const ALWAYS_LIVE = () => true;
const NOTHING_CONDITIONAL = (path: string) =>
  !path.startsWith("/blog") &&
  !path.startsWith("/memberships/") &&
  !Object.values<string>(LEGAL_ROUTES).includes(path);

describe("كل سطر في جدول التحويل", () => {
  it.each(LEGACY_REDIRECTS.map((row) => [row.kind, row.id, row.was, row] as const))(
    "%s %s (%s)",
    (_kind, _id, _was, row) => {
      const targets = matchLegacy(legacyUrl(row));
      expect(targets).toEqual(row.to);
      expect(matchLegacy(`/en${legacyUrl(row)}`)).toEqual(row.to);
      expect(matchLegacy(`/ar${legacyUrl(row)}`)).toEqual(row.to);
      expect(matchLegacy(`${legacyUrl(row)}/`)).toEqual(row.to);
      // الوجهة الأخيرة حية دائمًا: لا تحويل إلى 404 مهما كانت حالة النشر
      expect(NOTHING_CONDITIONAL(row.to[row.to.length - 1] ?? "")).toBe(true);
      expect(pickTarget(row.to, ALWAYS_LIVE)).toBe(row.to[0]);
    },
  );

  it("لا معرّف مكرر لنوع واحد", () => {
    const keys = LEGACY_REDIRECTS.map((row) => `${row.kind}:${row.id}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("الروابط القديمة المعروفة بنصها", () => {
  it.each([
    ["/من-نحن-نادي--رجالي-بريدة/page-41356177", "/#about"],
    ["/p/من-نحن-نادي+-رجالي-بريدة", "/#about"],
    ["/en/من-نحن-نادي--رجالي-بريدة/page-41356177", "/#about"],
    ["/contact-us/page-821249906", "/#contact"],
    ["/p/contact-us", "/#contact"],
    ["/en/contact-us", "/#contact"],
    ["/موقع-نادي-مسار-الأبطال-بريدة/page-874213302", "/location"],
    ["/p/موقع-نادي-مسار-الأبطال-بريدة", "/location"],
    ["/الأسئلة-الشائعة/page-1822549833", "/#faq"],
    ["/p/الأسئلة-الشائعة", "/#faq"],
    ["/p/دليل-شراء-اشتراك-نادي-رياضي", "/blog/choose-gym-membership-duration-buraidah"],
    ["/شروط-إستخدام-مسار-الابطال/page-531594692", "/terms"],
    ["/p/شروط-إستخدام-مسار-الابطال", "/terms"],
    ["/سياسة-الاستخدام/page-238445483", "/terms"],
    ["/سياسة-الخصوصية/page-238445483", "/privacy"],
    ["/سياسة-الخصوصية/page-1793428156", "/privacy"],
    ["/p/سياسة-الخصوصية", "/privacy"],
    ["/سياسة-الاستبدال--الاسترجاع-نادي-تاهيل-قريب/page-855201523", "/returns"],
    ["/p/سياسة-الاستبدال+-الاسترجاع-نادي+تاهيل+قريب", "/returns"],
    ["/be-strong-45/page-771232065", "/#services"],
    ["/عروض-اليوم-الوطني-96-اشتراكات-نادي-بريدة/c329370004", "/memberships"],
    ["/اشترك-9-أشهر-شهر-مجانًا/p1366726800", "/memberships"],
    ["/the-group-bouquet/p428248485", "/memberships"],
    ["/مدرب-شخصي-في-بريدة-8-حصص-تدريب-فردي/p1655018156", "/programs/personal-training"],
    ["/تأهيل-الإصابات-الرياضية-في-بريدة-6-جلسات/p1820471823", "/programs/rehab"],
    ["/تعليم-السباحة-للكبار-في-بريدة-6-جلسات/p2051613224", "/programs/adult-swimming"],
    ["/اشتراك-نادي-سنة-بريدة/p578113992", "/memberships/one-year"],
    ["/blog/تمارين-الكارديو-لحرق-الدهون/a-43762865", "/blog"],
    ["/blog/الكارديو-واللياقة/c-1234567", "/blog"],
    ["/blog/وسم/tag-7654321", "/blog"],
    ["/نادي-رياضي-بمسبح/tag-1347267750", "/facilities"],
    ["/وسم-آخر/tag-7654321", "/memberships"],
    ["/blog/author/1175227438", "/blog"],
  ])("%s ← %s", (old, expected) => {
    expect(matchLegacy(encodeURI(old))?.[0]).toBe(expected);
  });

  it.each(Object.entries(LEGACY_PATHS))("%s بنصه", (old, targets) => {
    expect(matchLegacy(old)).toEqual(targets);
    expect(matchLegacy(`/en${old}`)).toEqual(targets);
  });

  it.each(LEGACY_SLUG_PAGES.map(([keyword, to]) => [keyword, to] as const))(
    "صيغة /p/ بالكلمة «%s»",
    (keyword, to) => {
      expect(matchLegacy(encodeURI(`/p/x-${keyword}-y`))).toEqual(to);
    },
  );
});

describe("المعرّف المجهول والمسارات الجديدة", () => {
  it("معرّف بنمطه خارج الجدول إلى أقرب قسم لنوعه، لا 404", () => {
    expect(matchLegacy("/some-product/p999999999")).toEqual(LEGACY_FALLBACKS.product);
    expect(matchLegacy(encodeURI("/صفحة/page-999999999"))).toEqual(LEGACY_FALLBACKS.page);
    expect(matchLegacy("/some-category/c999999999")).toEqual(LEGACY_FALLBACKS.category);
    expect(matchLegacy("/blog/some-post/a-999999999")).toEqual(LEGACY_FALLBACKS.article);
    expect(matchLegacy(encodeURI("/p/صفحة-مجهولة"))).toEqual(["/"]);
  });

  it("مسارات الموقع الجديد لا تُحوَّل", () => {
    const live = [
      ...STATIC_PATHS,
      ...Object.values(LEGAL_ROUTES),
      "/en",
      "/en/memberships",
      "/memberships/three-months",
      "/memberships/p2",
      "/blog/training-while-fasting-ramadan-guide",
      "/blog/feed.xml",
      "/cart",
      "/checkout/one-year",
      "/admin/content",
      "/sitemap.xml",
      "/llms.txt",
      "/robots.txt",
      "/no-such-page",
    ];
    for (const path of live) {
      expect(matchLegacy(path), path).toBeNull();
    }
  });

  it("كل مسار في ROUTES وSTATIC_PATHS وجذور اللوحة لا يُحوَّل، بلغتيه", () => {
    const roots = [
      ...Object.values(ROUTES),
      ...STATIC_PATHS,
      "/admin",
      "/admin/login",
      "/admin/content/settings",
      "/admin/sales/orders",
      "/api/health",
    ];
    for (const path of roots) {
      expect(matchLegacy(path), path).toBeNull();
      expect(matchLegacy(`/en${path}`), `/en${path}`).toBeNull();
    }
  });

  it("مقطع لاتيني بلا شرطة ليس اسم سلة: معرّف تحته لا يُحوَّل", () => {
    for (const path of [
      "/admin/c1234567",
      "/admin/p1234567",
      "/admin/page-1234567",
      "/api/p1234567",
      "/memberships/p1234567",
      "/p1234567",
      "/c1234567",
      "/blog/feed/a-1234567",
      "/p/admin",
      "/p/memberships",
      "/a/b/p1234567",
    ]) {
      expect(matchLegacy(path), path).toBeNull();
    }
  });

  it("ترميز فاسد لا يطابق (الوسيط يردّه 400)", () => {
    expect(matchLegacy("/%E0%A4%A-x/p160158478")).toBeNull();
  });
});

describe("اختيار الوجهة الحية", () => {
  const down = (dead: readonly string[]) => (path: string) => !dead.includes(path);

  it("صفحة لم تُنشر تُحوَّل إلى أقرب أب حي", () => {
    const terms = matchLegacy("/terms-page/page-531594692") ?? ["/"];
    expect(pickTarget(terms, down([LEGAL_ROUTES.terms]))).toBe(ROUTES.memberships);
    expect(pickTarget(terms, ALWAYS_LIVE)).toBe(LEGAL_ROUTES.terms);
  });

  it("المدونة بلا مقال منشور: المقالان القديمان إلى الرئيسية", () => {
    const article = matchLegacy("/blog/cardio-post/a-43762865") ?? ["/"];
    expect(pickTarget(article, down([ROUTES.blog]))).toBe("/");
    expect(pickTarget(article, ALWAYS_LIVE)).toBe(ROUTES.blog);
  });

  it("باقة لم تعد تُباع: صفحة الاشتراكات", () => {
    const plan = matchLegacy("/three-months/p160158478") ?? ["/"];
    expect(pickTarget(plan, down(["/memberships/three-months"]))).toBe(ROUTES.memberships);
  });
});

describe("قاعدة ‎/ar‎ تترك الرابط القديم للوسيط (قفزة واحدة)", () => {
  // ما بعد ‎/ar/‎ كما يطابقه `next.config.ts`: الرابط الذي يطابق الذيل لا تحوّله قاعدة اللغة
  const skipped = new RegExp(`^(?!${LEGACY_TAIL_PATTERN}).*$`);

  it.each(LEGACY_REDIRECTS.map((row) => [row.kind, row.id, row] as const))(
    "%s %s يُستثنى من تحويل ‎/ar‎ ويطابقه الوسيط",
    (_kind, _id, row) => {
      const rest = legacyUrl(row).slice(1);
      expect(skipped.test(rest)).toBe(false);
      expect(matchLegacy(`/ar/${rest}`)).toEqual(row.to);
    },
  );

  it("مسارات الموقع الجديد تحت ‎/ar‎ تبقى لتحويل اللغة", () => {
    for (const rest of ["blog", "memberships/one-year", "location", "tools/cost-per-visit", ""]) {
      expect(skipped.test(rest), rest).toBe(true);
    }
  });
});
