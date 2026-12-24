import "server-only";
import {
  findPublicPerson,
  listBlogLocales,
  listPublicArticles,
  listPublicPeople,
  oldestClubId,
  type BlogScope,
} from "@masar/db";
import type { ProgramId } from "@masar/domain";
import { cache } from "react";
import { isSiteIndexable } from "@/config/indexability";
import { STATIC_PATHS } from "@/config/routes";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import { articleFromRecord, blogPerson } from "@/content/blog/from-record";
import type { Article, BlogPerson } from "@/content/blog/types";
import { programGuides } from "@/content/blog/visibility";
import { partitionArticles } from "@/content/blog/validate";
import { isLocale, type Locale } from "@/i18n/locales";
import { getDb } from "./db";
import { logger } from "./logger";

/**
 * المدونة من القاعدة (القرار 121) لنادي الموقع (أقدم نادٍ). قراءة واحدة لكل طلب مهما تعدد المستدعون
 * (الترويسة والوصف والصفحة). الإنتاج (`SITE_INDEXABLE=true`) يرى النسخ المنشورة وحدها؛ المعاينة ترى نسخ
 * العمل أيضًا بشريط «مسودة». مقال يخالف المخطط أو البوابة يُستبعد ويُسجَّل، ولا يُسقط الموقع.
 */
const CONTEXT = { staticPaths: STATIC_PATHS };

export function blogScope(): BlogScope {
  return isSiteIndexable(process.env.SITE_INDEXABLE) ? "published" : "visible";
}

const siteClub = cache(async (): Promise<{ id: string; timeZone: string } | null> => {
  const db = getDb();
  const id = await oldestClubId(db);
  if (id === null) {
    return null;
  }
  const club = await db.club.findUnique({ where: { id }, select: { timezone: true } });
  return { id, timeZone: club?.timezone ?? CLUB_TIME_ZONE };
});

const loadArticles = cache(async (scope: BlogScope): Promise<readonly Article[]> => {
  const club = await siteClub();
  if (club === null) {
    return [];
  }
  const records = await listPublicArticles(getDb(), club.id, scope);
  const mapped = records.flatMap((record) => {
    const article = articleFromRecord(record, club.timeZone);
    if (article === null) {
      logger.error("blog.invalid_doc", { slug: record.slug });
    }
    return article === null ? [] : [article];
  });
  const { valid, problems } = partitionArticles(mapped, CONTEXT);
  if (problems.length > 0) {
    logger.error("blog.invalid_articles", { count: problems.length, first: problems[0] ?? "" });
  }
  return valid;
});

/** المقالات الظاهرة في الوضع الحالي (الإنتاج: المنشور فقط؛ المعاينة: والمسودات). */
export function getVisibleArticles(): Promise<readonly Article[]> {
  return loadArticles(blogScope());
}

/** المنشور فقط، مهما كان الوضع: لخريطة الموقع والخلاصة وllms.txt. لا مسودة فيها أبدًا. */
export function getPublishedArticles(): Promise<readonly Article[]> {
  return loadArticles("published");
}

/** أدلة صفحة برنامج؛ عطل قراءة المقالات يُسجَّل ويُخفي القسم ولا يُسقط صفحة البرنامج. */
export async function getProgramGuides(program: ProgramId, locale: Locale) {
  try {
    return programGuides(program, await getVisibleArticles(), locale);
  } catch (error) {
    logger.error("blog.program_guides_failed", { error });
    return [];
  }
}

export async function getVisibleArticle(slug: string): Promise<Article | undefined> {
  return (await getVisibleArticles()).find((article) => article.slug === slug);
}

/** لغات المقالات بقراءة خفيفة؛ عطل القاعدة يُسجَّل ويُخفي رابط المدونة ولا يُسقط الصفحة. */
const loadLocales = cache(async (scope: BlogScope): Promise<Locale[]> => {
  try {
    const club = await siteClub();
    const locales = club === null ? [] : await listBlogLocales(getDb(), club.id, scope);
    return locales.filter(isLocale);
  } catch (error) {
    logger.error("blog.locales_failed", { error });
    return [];
  }
});

/** هل للمدونة مقال ظاهر بهذه اللغة؟ وإلا لا رابط لها ولا صفحة (404). */
export async function hasVisibleBlog(locale: Locale): Promise<boolean> {
  return (await loadLocales(blogScope())).includes(locale);
}

export function visibleBlogLocales(): Promise<Locale[]> {
  return loadLocales(blogScope());
}

/** لغات فيها مقال منشور: رابط الخلاصة في الرأس. */
export function publishedBlogLocales(): Promise<Locale[]> {
  return loadLocales("published");
}

/** شخص ظاهر للعامة (نشط موافق) بمعرّف صفحته، أو null. */
export async function getPublicPerson(slug: string): Promise<BlogPerson | null> {
  const club = await siteClub();
  const person = club === null ? null : await findPublicPerson(getDb(), club.id, slug);
  return person === null ? null : blogPerson(person);
}

/** كل الأشخاص الظاهرين (خريطة الموقع). */
export async function getPublicPeople(): Promise<BlogPerson[]> {
  const club = await siteClub();
  return club === null ? [] : (await listPublicPeople(getDb(), club.id)).map(blogPerson);
}
