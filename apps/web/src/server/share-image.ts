import "server-only";
import share from "@/assets/brand/share.png";
import { PHOTOS, type PhotoKey } from "@/config/photos";
import { defaultDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";

/**
 * صورة المشاركة لكل قسم (القرار 103): ثابتة من أصول الموقع نفسها، لا مولَّدة عند الطلب. الرئيسية والصفحات
 * العامة بالشعار الرسمي على الأسود ومضماره (1200×630)، والاشتراكات والمدونة بصورة رأس صفحتيهما
 * الحقيقية من النادي (16:9) ونصها البديل من القاموس. الروابط مجزّأة من البناء.
 */
export type ShareSection = "brand" | "memberships" | "blog";

const SECTION_PHOTOS: Readonly<Record<Exclude<ShareSection, "brand">, PhotoKey>> = {
  memberships: "benchRow",
  blog: "dumbbellRacks",
};

export interface SectionShareImage {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

export function sectionShareImage(section: ShareSection, locale: Locale): SectionShareImage {
  if (section === "brand") {
    return {
      path: share.src,
      width: share.width,
      height: share.height,
      alt: defaultDictionary(locale).club.logoAlt,
    };
  }
  const key = SECTION_PHOTOS[section];
  const photo = PHOTOS[key];
  return {
    path: photo.src,
    width: photo.width,
    height: photo.height,
    alt: defaultDictionary(locale).photos[key],
  };
}
