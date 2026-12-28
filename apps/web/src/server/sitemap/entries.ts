import { articleCover } from "@/config/article-covers";
import { articlePath, personPath, planPath, ROUTES, STORE_PATH } from "@/config/routes";
import type { Article, BlogPerson } from "@/content/blog/types";
import { articleLocales, articlesInLocale, isPublished } from "@/content/blog/visibility";
import { LOCALES, localizedPath, type Locale } from "@/i18n/locales";
import { alternateLanguages } from "../metadata";

/**
 * روابط خرائط الموقع مقسّمة (القرار 104): الصفحات، والاشتراكات، والمدونة. المعتمدة فقط (بلا معاملات)،
 * وصفحات 200 فقط، وكل رابط بلغتيه وبدائله المتبادلة. `lastmod` تاريخ تغيّر حقيقي أو يُحذف: Google يعتمده
 * فقط حين يكون دقيقًا، ويتجاهل `priority` و`changefreq` فلا نكتبهما.
 */
export const SITEMAP_SEGMENTS = ["pages", "memberships", "blog"] as const;
export type SitemapSegment = (typeof SITEMAP_SEGMENTS)[number];

export interface SitemapUrl {
  readonly loc: string;
  /** W3C Datetime: تاريخ أو لحظة كاملة */
  readonly lastmod?: string;
  /** hreflang ← الرابط، ويشمل الرابط نفسه و‎x-default‎ */
  readonly alternates: Readonly<Record<string, string>>;
  /** روابط مطلقة لصور ظاهرة في الصفحة (امتداد image:image) */
  readonly images?: readonly string[];
}

export interface SitemapInput {
  readonly origin: string;
  /** الاشتراكات المعروضة للبيع الآن بترتيب العرض، وآخر تغيير لكل منها */
  readonly plans: readonly { readonly slug: string; readonly modifiedAt: Date }[];
  /** نشر آخر إصدار محتوى (نصوص الموقع)، أو null قبل أول نشر */
  readonly contentPublishedAt: Date | null;
  /** كل المقالات؛ المسودات تُستبعد هنا مهما مُرِّر */
  readonly articles: readonly Article[];
  /** صور النادي الظاهرة في الرئيسية */
  readonly homeImages: readonly string[];
  /** صفحات المحتوى المنشورة الآن بلا لغة (الموقع، البرامج، والقانونيتان حين نُشرتا). */
  readonly contentPaths?: readonly string[];
  /** في متجر الشركاء عرض مفعّل الآن */
  readonly storeOpen?: boolean;
  /** الأشخاص الظاهرون للعامة (نشطون موافقون): صفحاتهم في قسم المدونة، بلا تاريخ تعديل محفوظ */
  readonly people?: readonly BlogPerson[];
}

interface PageSpec {
  readonly path: string;
  readonly locales: readonly Locale[];
  readonly lastmod?: (locale: Locale) => string | undefined;
  readonly images?: readonly string[];
}

function localized(origin: string, page: PageSpec): SitemapUrl[] {
  const alternates = alternateLanguages(origin, page.path, page.locales);
  return page.locales.map((locale) => {
    const lastmod = page.lastmod?.(locale);
    return {
      loc: `${origin}${localizedPath(locale, page.path)}`,
      ...(lastmod === undefined ? {} : { lastmod }),
      alternates,
      ...(page.images === undefined || page.images.length === 0 ? {} : { images: page.images }),
    };
  });
}

function latest(dates: readonly (Date | null)[]): string | undefined {
  const times = dates.filter((date) => date !== null).map((date) => date.getTime());
  return times.length === 0 ? undefined : new Date(Math.max(...times)).toISOString();
}

/** آخر تغيير في الكتالوج المعروض كله: الصفحات التي تسرد كل الباقات بأسعارها تتغير بتغيّر أي منها. */
function catalogModified(input: SitemapInput): string | undefined {
  return latest([...input.plans.map((plan) => plan.modifiedAt), input.contentPublishedAt]);
}

/**
 * الرئيسية والأداة تعرضان الباقات ونصوص الموقع، فتاريخهما الأحدث بين الكتالوج وآخر إصدار محتوى.
 * الخصوصية نص مقفل في الكود بلا تاريخ نشر محفوظ، فلا `lastmod` لها.
 */
function pages(input: SitemapInput): SitemapUrl[] {
  const modified = () => catalogModified(input);
  // صفحات المحتوى (الموقع، البرامج، القانونيتان) نصها من الإعدادات المنشورة وحدها: تاريخها آخر إصدار محتوى
  const contentModified = () => input.contentPublishedAt?.toISOString();
  const { origin } = input;
  return [
    ...localized(origin, {
      path: ROUTES.home,
      locales: LOCALES,
      lastmod: modified,
      images: input.homeImages,
    }),
    ...localized(origin, { path: ROUTES.costPerVisit, locales: LOCALES, lastmod: modified }),
    ...localized(origin, {
      path: ROUTES.facilities,
      locales: LOCALES,
      lastmod: contentModified,
    }),
    ...(input.contentPaths ?? []).flatMap((path) =>
      localized(origin, { path, locales: LOCALES, lastmod: contentModified }),
    ),
    ...(input.storeOpen === true ? localized(origin, { path: STORE_PATH, locales: LOCALES }) : []),
    // نصها في الكود بلا تاريخ محفوظ: بلا lastmod
    ...localized(origin, { path: ROUTES.trial, locales: LOCALES }),
    ...localized(origin, { path: ROUTES.fitnessAssessment, locales: LOCALES }),
    ...localized(origin, { path: ROUTES.privacy, locales: LOCALES }),
  ];
}

function memberships(input: SitemapInput): SitemapUrl[] {
  const { origin } = input;
  return [
    ...localized(origin, {
      path: ROUTES.memberships,
      locales: LOCALES,
      lastmod: () => catalogModified(input),
    }),
    ...input.plans.flatMap((plan) =>
      localized(origin, {
        path: planPath(plan.slug),
        locales: LOCALES,
        lastmod: () => plan.modifiedAt.toISOString(),
      }),
    ),
  ];
}

/** الغلاف المصمَّم الظاهر في صفحة المقال، لاكتشافه في بحث الصور. */
function coverImages(origin: string, slug: string): readonly string[] {
  const cover = articleCover(slug);
  return cover === undefined ? [] : [`${origin}${cover.image.src}`];
}

/** المدونة ومقالاتها من المنشور وحده: المسودة لا تظهر أبدًا، ولا فهرس مدونة بلا مقال منشور. */
function blog(input: SitemapInput): SitemapUrl[] {
  const published = input.articles.filter(isPublished);
  const blogLocales = LOCALES.filter((locale) => articlesInLocale(published, locale).length > 0);
  return [
    ...localized(input.origin, {
      path: ROUTES.blog,
      locales: blogLocales,
      lastmod: (locale) => articlesInLocale(published, locale)[0]?.updatedAt,
    }),
    ...published.flatMap((article) =>
      localized(input.origin, {
        path: articlePath(article.slug),
        locales: articleLocales(article, LOCALES),
        lastmod: () => article.updatedAt,
        images: coverImages(input.origin, article.slug),
      }),
    ),
    ...(input.people ?? []).flatMap((person) =>
      localized(input.origin, { path: personPath(person.slug), locales: person.locales }),
    ),
  ];
}

const BUILDERS: Readonly<Record<SitemapSegment, (input: SitemapInput) => SitemapUrl[]>> = {
  pages,
  memberships,
  blog,
};

export function segmentUrls(segment: SitemapSegment, input: SitemapInput): SitemapUrl[] {
  return BUILDERS[segment](input);
}

export interface SitemapIndexItem {
  readonly loc: string;
  readonly lastmod?: string;
}

export function segmentPath(segment: SitemapSegment): string {
  return `/sitemaps/${segment}.xml`;
}

/** أحدث `lastmod` في القسم، بمقارنة اللحظات لا النصوص (تاريخ المقال يوم، وتاريخ الباقة لحظة). */
function newest(urls: readonly SitemapUrl[]): string | undefined {
  const stamps = urls.flatMap((url) => (url.lastmod === undefined ? [] : [url.lastmod]));
  return stamps.reduce<string | undefined>(
    (best, stamp) => (best === undefined || Date.parse(stamp) > Date.parse(best) ? stamp : best),
    undefined,
  );
}

/** فهرس الخرائط: الأقسام غير الفارغة فقط (قسم بلا رابط ليس خريطة صالحة)، وتاريخ كل قسم أحدث ما فيه. */
export function sitemapIndex(input: SitemapInput): SitemapIndexItem[] {
  return SITEMAP_SEGMENTS.flatMap((segment) => {
    const urls = segmentUrls(segment, input);
    if (urls.length === 0) {
      return [];
    }
    const lastmod = newest(urls);
    return [
      {
        loc: `${input.origin}${segmentPath(segment)}`,
        ...(lastmod === undefined ? {} : { lastmod }),
      },
    ];
  });
}
