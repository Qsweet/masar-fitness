import { z } from "zod";
import { LOCALES } from "@/i18n/locales";
import { RECOMMENDATION_KINDS } from "./recommendation";
import { TOPIC_IDS } from "./topics";

/** حدود الشكل. الوصف 155 حرفًا حتى لا يُقص في نتائج البحث، وعنوان البحث 70 (يُنصح بنحو 60). */
export const DESCRIPTION_MAX = 155;
export const META_TITLE_MAX = 70;
export const META_TITLE_HINT = 60;
export const TITLE_MAX = 120;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const EARLIEST_SOURCE_YEAR = 1900;
const LATEST_SOURCE_YEAR = 2100;

/**
 * نص غير فارغ. فحص لا تحويل: مسافة طرف المقطع جزء من النص (بين النص والرابط)، والمحفوظ يُرسم كما هو،
 * فمخرج المخطط هو مدخله نفسه حرفًا بحرف.
 */
const text = z.string().refine((value) => value.trim().length > 0, "text must not be blank");
const isoDate = z.iso.date();

/** رابط خارجي: https إلى نطاق حقيقي فقط (لا http ولا javascript: ولا عنوان IP). */
export const httpsUrl = z.url({ protocol: /^https$/u, hostname: z.regexes.domain });

/** رابط داخلي: مسار في الموقع يبدأ بشرطة واحدة، بلا بادئة لغة (تُضاف عند العرض). */
const internalPath = z
  .string()
  .regex(/^\/(?!\/)[^\s\\]*$/u, "internal link must be a site path like /memberships")
  .refine(
    (path) => !LOCALES.some((locale) => path === `/${locale}` || path.startsWith(`/${locale}/`)),
    "internal link must not carry a locale prefix",
  );

/** رمز لغة ISO 639 من حرفين أو ثلاثة، ثم وسوم فرعية اختيارية (en، ar، en-GB). */
const LANGUAGE_TAG_SHAPE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u;

/** وسم لغة BCP 47 صحيح بصيغته القانونية (en، ar، en-GB…)، يُكتب في خاصية lang. */
export function isLanguageTag(tag: string): boolean {
  if (!LANGUAGE_TAG_SHAPE.test(tag)) {
    return false;
  }
  try {
    return Intl.getCanonicalLocales(tag)[0] === tag;
  } catch {
    return false;
  }
}

const languageTag = z
  .string()
  .refine(isLanguageTag, "lang: a canonical BCP 47 tag such as en or ar");

export function isInternalHref(href: string): boolean {
  return href.startsWith("/");
}

const segment = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("text"), text }),
  z.strictObject({
    type: z.literal("link"),
    text,
    href: z.union([internalPath, httpsUrl]),
  }),
]);

/** عناصر القائمة نصوص مختلفة: النص نفسه مفتاح العنصر عند العرض (key)، فلا يتكرر. */
const distinct = (values: readonly string[]) => new Set(values).size === values.length;
const DISTINCT_ITEMS = "list items must be distinct";
const items = z.array(text).min(1).refine(distinct, DISTINCT_ITEMS);

/** وجهة التوصية؛ الباقة المحددة معرّفها من الكتالوج، ومع الاشتراكات وحدها. */
const recommendation = z
  .strictObject({
    type: z.literal("recommendation"),
    kind: z.enum(RECOMMENDATION_KINDS),
    plan: z.string().regex(SLUG_PATTERN, "plan: a catalogue slug").optional(),
  })
  .refine((block) => block.plan === undefined || block.kind === "memberships", {
    error: "plan belongs to the memberships recommendation only",
  });

/** كتلة واحدة: يتحقق بها المحرر من كل كتلة قبل حفظ النسخة. */
export const blockSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("paragraph"), segments: z.array(segment).min(1) }),
  z.strictObject({ type: z.literal("list"), items }),
  z.strictObject({ type: z.literal("steps"), items }),
  z.strictObject({
    type: z.literal("table"),
    caption: text.optional(),
    head: z.array(text).min(2),
    rows: z.array(z.array(z.string())).min(1),
  }),
  z.strictObject({ type: z.literal("note"), title: text, text }),
  recommendation,
  z.strictObject({ type: z.literal("quote"), text, cite: text.optional() }),
  z.strictObject({ type: z.literal("faq"), question: text, answer: text }),
  z.strictObject({
    type: z.literal("image"),
    assetId: z.uuid(),
    alt: text,
    caption: text.optional(),
  }),
]);

const section = z.strictObject({
  id: z.string().regex(SLUG_PATTERN, "section id: lowercase latin, digits and hyphens"),
  heading: text,
  blocks: z.array(blockSchema).min(1),
});

const source = z.strictObject({
  title: text,
  publisher: text,
  url: httpsUrl,
  year: z.int().min(EARLIEST_SOURCE_YEAR).max(LATEST_SOURCE_YEAR),
  accessed: isoDate,
  lang: languageTag.optional(),
  publisherLang: languageTag.optional(),
});

/** نص الترجمة كما يُحفظ في نسخة المقال (`doc`)؛ المراجع في جدولها، تُضاف عند القراءة. */
const translationDoc = z.strictObject({
  title: text.max(TITLE_MAX),
  metaTitle: text.max(META_TITLE_MAX).optional(),
  description: text.max(DESCRIPTION_MAX),
  summary: text.optional(),
  keyTakeaways: z.array(text).refine(distinct, DISTINCT_ITEMS),
  sections: z.array(section).min(1),
  cover: z.strictObject({ assetId: z.uuid(), alt: text }).optional(),
});

const translation = translationDoc.extend({ sources: z.array(source) });

function atLeastOne(value: { readonly ar?: unknown; readonly en?: unknown }): boolean {
  return LOCALES.some((locale) => value[locale] !== undefined);
}

/**
 * نسخة المقال في القاعدة (`blog_article_versions.doc`، القرار 121): الترجمات وحدها، بلا HTML خام: كل
 * نص قيمة نصية تُرسم مُهرَّبة. يُتحقق منها عند الحفظ وعند القراءة.
 */
export const articleDocSchema = z.strictObject({
  translations: z
    .strictObject({ ar: translationDoc.optional(), en: translationDoc.optional() })
    .refine(atLeastOne, { error: "at least one translation" }),
});
export type ArticleDoc = z.infer<typeof articleDocSchema>;

/** شكل المقال، مسودة كانت أو منشورة. شروط النشر الإضافية في validate.ts. */
export const articleSchema = z.strictObject({
  slug: z.string().regex(SLUG_PATTERN, "slug: lowercase latin, digits and hyphens"),
  topic: z.enum(TOPIC_IDS),
  status: z.enum(["draft", "published"]),
  publishedAt: isoDate.optional(),
  updatedAt: isoDate,
  reviewedAt: isoDate.optional(),
  translations: z
    .strictObject({ ar: translation.optional(), en: translation.optional() })
    .refine(atLeastOne, { error: "at least one translation" }),
});
