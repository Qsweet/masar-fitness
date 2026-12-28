import "server-only";
import type { Metadata } from "next";
import { ROUTES } from "@/config/routes";
import { defaultDictionary } from "@/i18n/dictionaries";
import { DEFAULT_LOCALE, LOCALES, localizedPath, type Locale } from "@/i18n/locales";
import { publishedBlogLocales } from "./blog";
import { getEnv } from "./env";
import { sectionShareImage, type ShareSection } from "./share-image";

interface PageMetadataInput {
  readonly locale: Locale;
  /** مسار الصفحة بلا بادئة لغة. */
  readonly path: string;
  readonly title: string;
  readonly description: string;
  /** اللغات الموجودة فعلًا لهذه الصفحة (الافتراضي: كل اللغات). hreflang لا يذكر ترجمة غير موجودة. */
  readonly locales?: readonly Locale[];
  /** صفحة مقال: نوع OpenGraph «article» بتاريخي النشر والتعديل الحقيقيين. */
  readonly article?: { readonly publishedTime?: string; readonly modifiedTime: string };
  /** صفحة لا تُفهرس أبدًا (مسودة)، مهما كان إعداد الموقع. */
  readonly noindex?: boolean;
  /** قسم الصفحة: يحدد صورة المشاركة (الافتراضي صورة الشعار). */
  readonly section?: ShareSection;
  /** صورة الصفحة نفسها (غلاف المقال): تحل محل صورة القسم. */
  readonly shareImage?: ShareImage | undefined;
}

/** خلاصة RSS للغة الصفحة، لرابط الاكتشاف في الرأس. */
export interface FeedLink {
  readonly url: string;
  readonly title: string;
}

/** ما يُضاف إلى بيانات الصفحة من خارجها: صورة المشاركة، وخلاصة المدونة إن وُجدت لهذه اللغة. */
export interface PageExtras {
  readonly shareImage?: ShareImage;
  readonly feed?: FeedLink;
}

const RSS_TYPE = "application/rss+xml";

/** صورة المشاركة (OpenGraph): مسار نسبي للأصل وأبعادها ونصها البديل. */
export interface ShareImage {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

/**
 * بدائل اللغة المتبادلة: رابط لكل لغة موجودة، وx-default للعربية إن وُجدت وإلا لأول لغة موجودة.
 * كل صفحة من المجموعة تولّد القائمة نفسها، فالروابط متبادلة.
 */
export function alternateLanguages(
  origin: string,
  path: string,
  locales: readonly Locale[] = LOCALES,
): Record<string, string> {
  const urlFor = (target: Locale) => `${origin}${localizedPath(target, path)}`;
  const available = LOCALES.filter((target) => locales.includes(target));
  const fallback = available.includes(DEFAULT_LOCALE) ? DEFAULT_LOCALE : available[0];
  return {
    ...Object.fromEntries(available.map((target) => [target, urlFor(target)])),
    ...(fallback === undefined ? {} : { "x-default": urlFor(fallback) }),
  };
}

/** البيانات الوصفية بأصل الموقع صريحًا (للاختبار). الصفحات تستعمل pageMetadata. */
export function buildPageMetadata(
  origin: string,
  input: PageMetadataInput,
  extras: PageExtras = {},
): Metadata {
  const { locale, path, title, description, article, noindex = false } = input;
  const { shareImage, feed } = extras;
  const url = `${origin}${localizedPath(locale, path)}`;
  // الصورة في كل صفحة صراحةً: openGraph الصفحة يحل محل ما فوقها كاملًا ولا يرث صورة ملف
  const images =
    shareImage === undefined
      ? []
      : [
          {
            url: `${origin}${shareImage.path}`,
            width: shareImage.width,
            height: shareImage.height,
            alt: shareImage.alt,
          },
        ];
  const openGraph: Metadata["openGraph"] =
    article === undefined
      ? { title, description, url, locale, type: "website", images }
      : {
          title,
          description,
          url,
          locale,
          images,
          type: "article",
          modifiedTime: article.modifiedTime,
          ...(article.publishedTime === undefined ? {} : { publishedTime: article.publishedTime }),
        };
  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: alternateLanguages(origin, path, input.locales),
      ...(feed === undefined ? {} : { types: { [RSS_TYPE]: [feed] } }),
    },
    openGraph,
    // صريحة لا مشتقة: بطاقة الصورة الكبيرة بالعنوان والوصف والصورة نفسها (X ومن يقرأ وسومه)
    twitter: { card: "summary_large_image", title, description, images },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

/** خلاصة المدونة بلغة الصفحة، فقط حين لها مقال منشور بهذه اللغة (وإلا فالخلاصة 404). */
async function feedLink(origin: string, locale: Locale): Promise<FeedLink | undefined> {
  if (!(await publishedBlogLocales()).includes(locale)) {
    return undefined;
  }
  return {
    url: `${origin}${localizedPath(locale, `${ROUTES.blog}/feed.xml`)}`,
    title: defaultDictionary(locale).blog.title,
  };
}

/** عنوان ووصف ورابط معتمد وبدائل لغوية لكل صفحة: رابط واحد لكل لغة، والعربية هي الافتراضية. */
export async function pageMetadata(input: PageMetadataInput): Promise<Metadata> {
  const origin = getEnv().SITE_URL;
  const feed = await feedLink(origin, input.locale);
  return buildPageMetadata(origin, input, {
    shareImage: input.shareImage ?? sectionShareImage(input.section ?? "brand", input.locale),
    ...(feed === undefined ? {} : { feed }),
  });
}
