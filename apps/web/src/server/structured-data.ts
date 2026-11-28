import type { FaqEntry } from "@/components/home/faq";
import { articlePath, ROUTES } from "@/config/routes";
import type { Crumb } from "@/content/blog/crumbs";
import type { Article, ArticleTranslation, Reviewer } from "@/content/blog/types";
import { localizedPath, type Locale } from "@/i18n/locales";
import { faqNode, gymFacts, openingHours, type ClubData } from "./club-structured-data";
import type { JsonObject } from "./json-ld";

/**
 * البيانات المنظَّمة (schema.org) تصف ما في الصفحة فقط، وتساعد الفهم لا الترتيب (docs/BLOG.md).
 * ساعات العمل والحسابات الاجتماعية وسنة التأسيس ظاهرة في الرئيسية، من الإعدادات المنشورة (القرار 95).
 * لا aggregateRating: تقييم Google الظاهر مصدره موقع آخر، وإرشادات Google لا تقبل وسم تقييمات مأخوذة
 * من موقع آخر (القرار 49). لا نطاق أسعار. FAQPage للأسئلة الظاهرة في الرئيسية وحدها (القرار 97).
 */
export const CONTEXT = "https://schema.org";

export interface SiteIdentity {
  readonly origin: string;
  readonly locale: Locale;
  readonly clubName: string;
  /** رابط مطلق لصورة الشعار */
  readonly logoUrl: string;
}

export const ids = (origin: string) => ({
  organization: `${origin}/#organization`,
  gym: `${origin}/#gym`,
  website: `${origin}/#website`,
});

export function absolute(identity: SiteIdentity, path: string): string {
  return `${identity.origin}${localizedPath(identity.locale, path)}`;
}

/** النادي جهةً: مؤلف المقالات وناشرها. المعرّف واحد في كل الصفحات فتندمج الأوصاف. */
export function organizationNode(identity: SiteIdentity): JsonObject {
  return {
    "@type": "Organization",
    "@id": ids(identity.origin).organization,
    name: identity.clubName,
    url: absolute(identity, ROUTES.home),
    logo: { "@type": "ImageObject", url: identity.logoUrl },
  };
}

/** الموقع نفسه. يُعلَن في كل رسم يشير إليه (isPartOf)، فلا يبقى المعرّف معلّقًا خارج الرئيسية. */
export function websiteNode(identity: SiteIdentity): JsonObject {
  const id = ids(identity.origin);
  return {
    "@type": "WebSite",
    "@id": id.website,
    name: identity.clubName,
    url: absolute(identity, ROUTES.home),
    inLanguage: identity.locale,
    publisher: { "@id": id.organization },
  };
}

/**
 * الرئيسية: الجهة، والنادي مكانًا (ExerciseGym)، والموقع، وأسئلتها الشائعة حين يظهر منها سؤال. حقائق
 * النادي من الإعدادات المنشورة كما تظهر في الصفحة (`club-structured-data.ts`).
 */
export function homeGraph(identity: SiteIdentity, page: HomeGraphInput): JsonObject {
  const id = ids(identity.origin);
  const url = absolute(identity, ROUTES.home);
  return {
    "@context": CONTEXT,
    "@graph": [
      organizationNode(identity),
      {
        "@type": "ExerciseGym",
        "@id": id.gym,
        name: identity.clubName,
        description: page.description,
        url,
        logo: identity.logoUrl,
        image: [...page.imageUrls],
        ...gymFacts(page.club, identity.locale),
        openingHoursSpecification: openingHours(page.club),
        parentOrganization: { "@id": id.organization },
      },
      websiteNode(identity),
      ...(page.faq.length === 0 ? [] : [faqNode(url, page.faq)]),
    ],
  };
}

export interface HomeGraphInput {
  readonly description: string;
  readonly imageUrls: readonly string[];
  readonly club: ClubData;
  /** الأسئلة الظاهرة في قسم ‎#faq‎ بلغة الصفحة. */
  readonly faq: readonly FaqEntry[];
}

export function breadcrumbNode(identity: SiteIdentity, id: string, crumbs: readonly Crumb[]) {
  return {
    "@type": "BreadcrumbList",
    "@id": id,
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: absolute(identity, crumb.path),
    })),
  } satisfies JsonObject;
}

function citations(translation: ArticleTranslation): JsonObject[] {
  return translation.sources.map((source) => ({
    "@type": "CreativeWork",
    name: source.title,
    url: source.url,
    datePublished: String(source.year),
    ...(source.lang === undefined ? {} : { inLanguage: source.lang }),
    publisher: { "@type": "Organization", name: source.publisher },
  }));
}

function blogPosting(
  identity: SiteIdentity,
  article: Article,
  translation: ArticleTranslation,
  pageId: string,
): JsonObject {
  const organization = organizationNode(identity);
  return {
    "@type": "BlogPosting",
    "@id": `${absolute(identity, articlePath(article.slug))}#article`,
    headline: translation.title,
    description: translation.description,
    ...(article.publishedAt === undefined ? {} : { datePublished: article.publishedAt }),
    dateModified: article.updatedAt,
    inLanguage: identity.locale,
    author: organization,
    publisher: organization,
    mainEntityOfPage: { "@id": pageId },
    citation: citations(translation),
  };
}

/** المراجعة تُعلن فقط لمقال منشور بمراجع مسجَّل وتاريخ مراجعة، كما تظهر في رأس الصفحة. */
function review(article: Article, reviewer: Reviewer | undefined, locale: Locale): JsonObject {
  if (
    article.status !== "published" ||
    reviewer === undefined ||
    article.reviewedAt === undefined
  ) {
    return {};
  }
  return {
    lastReviewed: article.reviewedAt,
    reviewedBy: {
      "@type": "Person",
      name: reviewer.name[locale],
      hasCredential: {
        "@type": "EducationalOccupationalCredential",
        name: reviewer.credential[locale],
      },
    },
  };
}

export interface ArticleGraphInput {
  readonly article: Article;
  readonly translation: ArticleTranslation;
  readonly reviewer: Reviewer | undefined;
  /** مسار التنقل الظاهر في الصفحة: الرئيسية ← المدونة ← المقال */
  readonly crumbs: readonly Crumb[];
}

/** صفحة المقال: WebPage كيانها الرئيسي BlogPosting، والموقع الذي هي جزء منه، ومسار التنقل. */
export function articleGraph(identity: SiteIdentity, input: ArticleGraphInput): JsonObject {
  const { article, translation } = input;
  const url = absolute(identity, articlePath(article.slug));
  const pageId = `${url}#webpage`;
  const breadcrumbId = `${url}#breadcrumb`;
  return {
    "@context": CONTEXT,
    "@graph": [
      {
        "@type": "WebPage",
        "@id": pageId,
        url,
        name: translation.title,
        description: translation.description,
        inLanguage: identity.locale,
        isPartOf: { "@id": ids(identity.origin).website },
        breadcrumb: { "@id": breadcrumbId },
        ...review(article, input.reviewer, identity.locale),
        mainEntity: blogPosting(identity, article, translation, pageId),
      },
      websiteNode(identity),
      breadcrumbNode(identity, breadcrumbId, input.crumbs),
    ],
  };
}
