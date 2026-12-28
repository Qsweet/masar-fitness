import "server-only";
import logo from "@/assets/brand/logo.png";
import { articleCover } from "@/config/article-covers";
import { topicPhoto } from "@/config/blog-photos";
import { mediaFileUrl } from "@/config/media-library";
import { PHOTOS } from "@/config/photos";
import type { Article, ArticleTranslation } from "@/content/blog/types";
import type { Locale } from "@/i18n/locales";
import { getEnv } from "./env";
import type { ShareImage } from "./metadata";
import { sectionShareImage, type ShareSection } from "./share-image";
import type { SiteIdentity } from "./structured-data";

/**
 * هوية الموقع للبيانات المنظَّمة: الأصل من الإعداد، والاسم من المحتوى المحلول (`getSiteContent`)
 * فيطابق ما في الصفحة، والشعار برابط مطلق.
 */
export function siteIdentity(locale: Locale, clubName: string): SiteIdentity {
  const origin = getEnv().SITE_URL;
  return {
    origin,
    locale,
    clubName,
    logoUrl: `${origin}${logo.src}`,
  };
}

/** روابط مطلقة لصور النادي الحقيقية (الظاهرة في الرئيسية). */
export function clubPhotoUrls(): string[] {
  const origin = getEnv().SITE_URL;
  return Object.values(PHOTOS).map((photo) => `${origin}${photo.src}`);
}

/** غلاف المقال كما يظهر في صفحته: من المكتبة، أو المصمَّم له، أو لا شيء. */
export function articleShareImage(
  article: Pick<Article, "slug" | "media">,
  translation: Pick<ArticleTranslation, "cover">,
  locale: Locale,
): ShareImage | undefined {
  const { cover } = translation;
  const media = cover === undefined ? undefined : article.media?.[cover.assetId];
  if (cover !== undefined && media !== undefined) {
    const width = media.widths.at(-1) ?? media.width;
    return {
      path: mediaFileUrl(media.hash, width, "webp"),
      width,
      height: Math.round((width * media.height) / media.width),
      alt: cover.alt,
    };
  }
  const designed = articleCover(article.slug);
  if (designed === undefined) {
    return undefined;
  }
  const { src, width, height } = designed.image;
  return { path: src, width, height, alt: designed.alt[locale] };
}

/** رابط مطلق لصورة المقال: غلافه، أو صورة موضوعه في فهرس المدونة. */
export function articleImageUrl(
  article: Pick<Article, "slug" | "topic" | "media">,
  translation: Pick<ArticleTranslation, "cover">,
  locale: Locale,
): string {
  const path =
    articleShareImage(article, translation, locale)?.path ?? PHOTOS[topicPhoto(article.topic)].src;
  return `${getEnv().SITE_URL}${path}`;
}

/** رابط مطلق لصورة القسم (صورة رأس صفحته): الصورة نفسها في وسوم المشاركة والبيانات المنظَّمة. */
export function sectionImageUrl(section: ShareSection, locale: Locale): string {
  return `${getEnv().SITE_URL}${sectionShareImage(section, locale).path}`;
}
