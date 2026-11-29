import type { PersonRecord, PublicArticleRecord, ReferenceRecord } from "@masar/db";
import { formatZonedDateTime, hasEnglishProfile, isValidReviewer } from "@masar/domain";
import type { Locale } from "@/i18n/locales";
import { articleDocSchema } from "./schema";
import type { Article, ArticleTranslation, BlogPerson, IsoDate, Source } from "./types";

/**
 * سجل المقال من القاعدة ← المقال كما يرسمه الموقع (القرار 121). نص النسخة يمر بمخطط zod نفسه، والمراجع
 * من جدولها بترتيبها (أرقام الإحالة [n])، والتواريخ أيام بمنطقة النادي. الناشر المكتوب نصًا واحدًا للغتين
 * بلغة المرجع (`publisherLang`)، والمكتوب بكل لغة بلغة الصفحة، كما كانت المقالات في الكود.
 */
const ISO_DAY_LENGTH = 10;

export function clubDay(instant: Date, timeZone: string): IsoDate {
  return formatZonedDateTime(instant, timeZone).slice(0, ISO_DAY_LENGTH);
}

export function sourcesFor(locale: Locale, references: readonly ReferenceRecord[]): Source[] {
  return references.map((reference) => {
    const shared = reference.publisher.ar === reference.publisher.en;
    return {
      title: reference.title,
      publisher: reference.publisher[locale],
      url: reference.url,
      year: reference.year,
      accessed: reference.accessedOn,
      ...(reference.lang === null ? {} : { lang: reference.lang }),
      ...(reference.lang !== null && shared ? { publisherLang: reference.lang } : {}),
    };
  });
}

/** الشخص للعامة: ما لم يُكتب بالإنجليزية يُعرض بالعربية (الاسم اسم)، وصفحته الإنجليزية حين كُتب. */
export function blogPerson(person: PersonRecord): BlogPerson {
  const both = (text: { readonly ar: string; readonly en: string }) => ({
    ar: text.ar,
    en: text.en === "" ? text.ar : text.en,
  });
  return {
    slug: person.slug,
    name: both(person.name),
    role: both(person.role),
    credential: both(person.credentials),
    bio: both(person.bio),
    locales: hasEnglishProfile(person) ? ["ar", "en"] : ["ar"],
    photo: person.photo,
  };
}

function translationsOf(record: PublicArticleRecord) {
  const parsed = articleDocSchema.safeParse(record.version.doc);
  if (!parsed.success) {
    return null;
  }
  const entries = (["ar", "en"] as const).flatMap((locale) => {
    const doc = parsed.data.translations[locale];
    if (doc === undefined) {
      return [];
    }
    const translation: ArticleTranslation = {
      ...doc,
      sources: sourcesFor(locale, record.version.references),
    };
    return [[locale, translation] as const];
  });
  return Object.fromEntries(entries) as Partial<Record<Locale, ArticleTranslation>>;
}

function reviewOf(record: PublicArticleRecord, timeZone: string) {
  const { review } = record;
  if (!record.showsPublished || review === null) {
    return {};
  }
  return {
    reviewedAt: clubDay(review.createdAt, timeZone),
    // صفة المراجع ونشاطه وموافقته معًا (القرار 129)؛ وإلا لا اسم، والبوابة تستبعد المنشور
    ...(isValidReviewer(review.reviewer) ? { reviewer: blogPerson(review.reviewer) } : {}),
  };
}

/**
 * «آخر تحديث»: يوم إنشاء النسخة المعروضة، ولا يسبق أول نشر (النسخة الأولى تُكتب قبل نشرها). تعديل منشور
 * يُكتب بعد النشر فتاريخه تاريخ نسخته.
 */
function updatedAt(record: PublicArticleRecord): Date {
  const created = record.version.createdAt;
  const first = record.showsPublished ? record.firstPublishedAt : null;
  return first !== null && first > created ? first : created;
}

/** المقال، أو null إن كان نص نسخته لا يطابق المخطط (يُستبعد ويُسجَّل). */
export function articleFromRecord(record: PublicArticleRecord, timeZone: string): Article | null {
  const translations = translationsOf(record);
  if (translations === null) {
    return null;
  }
  const firstPublished = record.showsPublished ? record.firstPublishedAt : null;
  return {
    slug: record.slug,
    topic: record.topic,
    status: record.showsPublished ? "published" : "draft",
    ...(firstPublished === null ? {} : { publishedAt: clubDay(firstPublished, timeZone) }),
    updatedAt: clubDay(updatedAt(record), timeZone),
    ...reviewOf(record, timeZone),
    ...(record.author === null ? {} : { author: blogPerson(record.author) }),
    translations,
    media: Object.fromEntries(record.version.media.map((image) => [image.id, image])),
  };
}
