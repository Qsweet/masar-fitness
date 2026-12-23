import "server-only";
import logo from "@/assets/brand/logo.png";
import { topicPhoto } from "@/config/blog-photos";
import { mediaFileUrl } from "@/config/media-library";
import { PHOTOS } from "@/config/photos";
import type { Article, ArticleTranslation } from "@/content/blog/types";
import type { Locale } from "@/i18n/locales";
import { getEnv } from "./env";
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

/** رابط مطلق لصورة المقال: غلاف ترجمته من المكتبة كما يظهر في الصفحة، أو صورة موضوعه في فهرس المدونة. */
export function articleImageUrl(
  article: Pick<Article, "topic" | "media">,
  translation: Pick<ArticleTranslation, "cover">,
): string {
  const { cover } = translation;
  const image = cover === undefined ? undefined : article.media?.[cover.assetId];
  const path =
    image === undefined
      ? PHOTOS[topicPhoto(article.topic)].src
      : mediaFileUrl(image.hash, image.widths.at(-1) ?? image.width, "webp");
  return `${getEnv().SITE_URL}${path}`;
}

/** رابط مطلق لصورة القسم (صورة رأس صفحته): الصورة نفسها في وسوم المشاركة والبيانات المنظَّمة. */
export function sectionImageUrl(section: ShareSection, locale: Locale): string {
  return `${getEnv().SITE_URL}${sectionShareImage(section, locale).path}`;
}
