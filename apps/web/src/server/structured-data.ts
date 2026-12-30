import type { FaqEntry } from "@/components/home/faq";
import { otherClubNames } from "@/config/club-names";
import { articlePath, personPath, ROUTES } from "@/config/routes";
import type { Crumb } from "@/content/blog/crumbs";
import { articleWords } from "@/content/blog/reading-time";
import type { Article, ArticleTranslation, BlogPerson } from "@/content/blog/types";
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
    alternateName: otherClubNames(identity.clubName),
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
    alternateName: otherClubNames(identity.clubName),
    url: absolute(identity, ROUTES.home),
    inLanguage: identity.locale,
    publisher: { "@id": id.organization },
  };
}

/**
 * النادي مكانًا (ExerciseGym) بمعرّف واحد `#gym` في الرئيسية وصفحة الموقع، من الإعدادات المنشورة نفسها التي
 * ترسم الصفحة (`club-structured-data.ts`).
 */
export function gymNode(identity: SiteIdentity, input: GymInput): JsonObject {
  const id = ids(identity.origin);
  return {
    "@type": "ExerciseGym",
    "@id": id.gym,
    name: identity.clubName,
    alternateName: otherClubNames(identity.clubName),
    description: input.description,
    url: absolute(identity, ROUTES.home),
    logo: identity.logoUrl,
    image: [...input.imageUrls],
    ...gymFacts(input.club, identity.locale),
    openingHoursSpecification: openingHours(input.club),
    parentOrganization: { "@id": id.organization },
  };
}

/**
 * الرئيسية: الجهة، والنادي مكانًا (ExerciseGym)، والموقع، وأسئلتها الشائعة حين يظهر منها سؤال. حقائق
 * النادي من الإعدادات المنشورة كما تظهر في الصفحة (`club-structured-data.ts`).
 */
export function homeGraph(identity: SiteIdentity, page: HomeGraphInput): JsonObject {
  const url = absolute(identity, ROUTES.home);
  return {
    "@context": CONTEXT,
    "@graph": [
      organizationNode(identity),
      gymNode(identity, page),
      websiteNode(identity),
      ...(page.faq.length === 0 ? [] : [faqNode(url, page.faq)]),
    ],
  };
}

export interface GymInput {
  readonly description: string;
  readonly imageUrls: readonly string[];
  readonly club: ClubData;
}

export interface HomeGraphInput extends GymInput {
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

/** صفحة الشخص بلغة الصفحة إن كانت لها، وإلا العربية: الرابط الذي يظهر في رأس المقال. */
function personUrl(identity: SiteIdentity, person: BlogPerson): string {
  const locale = person.locales.includes(identity.locale) ? identity.locale : "ar";
  return `${identity.origin}${localizedPath(locale, personPath(person.slug))}`;
}

/**
 * شخص حقيقي ظاهر (القرار 123): بمعرّف صفحته فتندمج أوصافه بين المقالات وصفحته، ومؤهله كما يُكتب، وجهة
 * عمله النادي. لا `sameAs` ولا صورة ما لم يرسلها المالك.
 */
export function personNode(identity: SiteIdentity, person: BlogPerson): JsonObject {
  const url = personUrl(identity, person);
  const credential = person.credential[identity.locale];
  return {
    "@type": "Person",
    "@id": `${identity.origin}${personPath(person.slug)}#person`,
    name: person.name[identity.locale],
    url,
    jobTitle: person.role[identity.locale],
    ...(credential === ""
      ? {}
      : { hasCredential: { "@type": "EducationalOccupationalCredential", name: credential } }),
    worksFor: { "@id": ids(identity.origin).organization },
  };
}

function blogPosting(identity: SiteIdentity, input: ArticleGraphInput, pageId: string): JsonObject {
  const { article, translation } = input;
  const organization = organizationNode(identity);
  return {
    "@type": "BlogPosting",
    "@id": `${absolute(identity, articlePath(article.slug))}#article`,
    headline: translation.title,
    description: translation.description,
    ...(article.publishedAt === undefined ? {} : { datePublished: article.publishedAt }),
    dateModified: article.updatedAt,
    image: input.imageUrl,
    articleSection: input.section,
    wordCount: articleWords(translation),
    inLanguage: identity.locale,
    // مؤلف بشري حقيقي فقط إن وُجد؛ وإلا فالنادي كما كان
    author: article.author === undefined ? organization : personNode(identity, article.author),
    publisher: organization,
    mainEntityOfPage: { "@id": pageId },
    citation: citations(translation),
  };
}

/**
 * المراجعة تُعلن فقط لمقال منشور بمراجع ظاهر وتاريخ مراجعة، كما تظهر في رأس الصفحة: `reviewedBy`
 * و`lastReviewed` من خصائص WebPage في schema.org.
 */
function review(identity: SiteIdentity, article: Article): JsonObject {
  const { reviewer } = article;
  if (
    article.status !== "published" ||
    reviewer === undefined ||
    article.reviewedAt === undefined
  ) {
    return {};
  }
  return { lastReviewed: article.reviewedAt, reviewedBy: personNode(identity, reviewer) };
}

export interface ArticleGraphInput {
  readonly article: Article;
  readonly translation: ArticleTranslation;
  /** مسار التنقل الظاهر في الصفحة: الرئيسية ← المدونة ← المقال */
  readonly crumbs: readonly Crumb[];
  /** غلاف المقال، أو صورة موضوعه في فهرس المدونة إن لم يكن له غلاف؛ برابط مطلق */
  readonly imageUrl: string;
  /** اسم قسم المدونة الظاهر */
  readonly section: string;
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
        ...review(identity, article),
        mainEntity: blogPosting(identity, input, pageId),
      },
      websiteNode(identity),
      breadcrumbNode(identity, breadcrumbId, input.crumbs),
    ],
  };
}
