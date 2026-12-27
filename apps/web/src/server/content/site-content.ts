import "server-only";
import {
  applyTextOverrides,
  type SettingValues,
  type SliderState,
  type TextOverrides,
} from "@masar/domain";
import { findRelease, latestRelease, oldestClubId } from "@masar/db";
import { cache } from "react";
import { defaultDictionary, type Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { getDb } from "../db";
import { logger } from "../logger";
import { textRegistry } from "./registry";
import { previewTexts, type PreviewTarget } from "./preview";
import { createPublishedReader } from "./resolver";
import { siteSettings } from "./settings";

/**
 * مُحلِّل المحتوى العام الوحيد (ADMIN_A3_CONTENT §4): القاموس الافتراضي وفوقه تجاوزات الإصدار المنشور.
 * كل صفحة عامة و`generateMetadata` والتذييل وJSON-LD وllms.txt والخلاصة تقرأ منه، فالنص واحد في كل
 * مكان. `cache` من React: قراءة واحدة لكل طلب ولغة.
 */
export interface SiteContent {
  readonly dictionary: Dictionary;
  /** الشريط تحت الواجهة (ADMIN_A3_SLIDER §9) من اللقطة نفسها؛ ما يسري منه يُحسب عند العرض. */
  readonly slider: SliderState;
  /** الإعدادات المنظَّمة (§5): التواصل والأوقات والأسئلة وأقسام الرئيسية وما معها، بقيمها الفعلية. */
  readonly settings: SettingValues;
  /** إعدادات نُشرت ولم تُقرأ (`PublishedContent.lostSettings`): افتراضيها المعروض ليس ما نُشر. */
  readonly lostSettings: readonly string[];
  readonly releaseId: string | null;
  readonly mode: "published" | "preview" | "defaults";
  /** ما يُعاين (لشريط المعاينة)، أو null للمنشور. */
  readonly preview: PreviewTarget | null;
}

const readPublished = createPublishedReader(
  {
    siteClubId: () => oldestClubId(getDb()),
    latestReleaseId: async (clubId) => (await latestRelease(getDb(), clubId))?.id ?? null,
    releaseSnapshot: async (clubId, releaseId) =>
      (await findRelease(getDb(), clubId, releaseId))?.snapshot ?? null,
  },
  textRegistry,
  logger,
);

/**
 * الشريط المنشور ونادي الموقع لخدمة الصور العامة (القرار 77): القارئ نفسه بذاكرة لقطاته، فلا يُعاد
 * تحليل اللقطة لكل صورة، والقاعدة معطلة ⇒ آخر قراءة سليمة فتبقى صور الشريط المعروض تُخدَّم.
 */
export async function publishedSlider(): Promise<{
  readonly clubId: string | null;
  readonly slider: SliderState;
}> {
  const published = await readPublished();
  return { clubId: published.clubId, slider: published.slider };
}

/** القاموس المدموج لكل مجموعة تجاوزات ولغة، فلا يُعاد الدمج في كل طلب. */
const merged = new WeakMap<TextOverrides, Partial<Record<Locale, Dictionary>>>();

export function dictionaryWith(overrides: TextOverrides, locale: Locale): Dictionary {
  const base = defaultDictionary(locale);
  if (overrides.size === 0) {
    return base;
  }
  const byLocale = merged.get(overrides) ?? {};
  const dictionary = byLocale[locale] ?? applyTextOverrides(base, overrides, locale);
  merged.set(overrides, { ...byLocale, [locale]: dictionary });
  return dictionary;
}

/**
 * المنشور دائمًا، ولو حمل الطلب كوكي المعاينة: خريطة الموقع وllms.txt والخلاصة (لا تُعاين، ويقرؤها
 * الزاحف).
 */
export const getPublishedContent = cache(async (locale: Locale): Promise<SiteContent> => {
  const published = await readPublished();
  return {
    dictionary: dictionaryWith(published.overrides, locale),
    slider: published.slider,
    settings: siteSettings(published.settings),
    lostSettings: published.lostSettings,
    releaseId: published.releaseId,
    mode: published.mode,
    preview: null,
  };
});

/** محتوى الصفحة العامة: معاينة الموظف إن صحّت كل شروطها، وإلا المنشور. */
export const getSiteContent = cache(async (locale: Locale): Promise<SiteContent> => {
  const preview = await previewTexts();
  if (preview === null) {
    return getPublishedContent(locale);
  }
  return {
    dictionary: dictionaryWith(preview.overrides, locale),
    slider: preview.slider,
    settings: siteSettings(preview.settings),
    lostSettings: [],
    releaseId: preview.releaseId,
    mode: "preview",
    preview: preview.target,
  };
});
