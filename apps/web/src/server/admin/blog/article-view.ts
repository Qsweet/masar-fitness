import "server-only";
import { notFound } from "next/navigation";
import {
  blogStatusCounts,
  findAdminArticle,
  listAdminArticles,
  listPeople,
  listPublicArticles,
  type AdminArticleRecord,
  type AdminArticleRow,
  type BlogStatusCounts,
  type PublicArticleRecord,
} from "@masar/db";
import { isBlogStatus, type BlogStatus } from "@masar/domain";
import { articleFromRecord } from "@/content/blog/from-record";
import { articleDocSchema, type ArticleDoc } from "@/content/blog/schema";
import type { Article } from "@/content/blog/types";
import { getDb } from "../../db";
import { clubTimezone } from "../content/timezone";

/** قراءات صفحات المدونة في اللوحة (القرار 121): من نادي الموظف وحده. */
export interface AdminArticle {
  readonly record: AdminArticleRecord;
  /** نص النسخة الحالية بعد المخطط، أو null إن خالفه (لا يُحرَّر ولا يُنشر حتى يُصلح) */
  readonly doc: ArticleDoc | null;
  readonly title: string;
}

export function docOf(value: unknown): ArticleDoc | null {
  const parsed = articleDocSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** عنوان المقال للوحة: العربي، وإلا الإنجليزي، وإلا فارغ. */
export function titleOf(doc: ArticleDoc | null): string {
  return doc?.translations.ar?.title ?? doc?.translations.en?.title ?? "";
}

export async function loadAdminArticle(clubId: string, id: string): Promise<AdminArticle | null> {
  const record = await findAdminArticle(getDb(), clubId, id);
  if (record === null) {
    return null;
  }
  const doc = docOf(record.current.doc);
  return { record, doc, title: titleOf(doc) };
}

export interface ArticleListing {
  readonly rows: readonly (AdminArticleRow & { readonly title: string })[];
  readonly counts: BlogStatusCounts;
  readonly status: BlogStatus | null;
}

export async function loadArticleListing(clubId: string, raw: unknown): Promise<ArticleListing> {
  const status = typeof raw === "string" && isBlogStatus(raw) ? raw : null;
  const [rows, counts] = await Promise.all([
    listAdminArticles(getDb(), clubId, status),
    blogStatusCounts(getDb(), clubId),
  ]);
  return { rows: rows.map((row) => ({ ...row, title: titleOf(docOf(row.doc)) })), counts, status };
}

/** نسخة العمل كما سيرسمها الموقع (للمعاينة وفحص المحتوى قبل النشر): مسودة بلا مراجع بشري. */
export async function previewArticle(
  clubId: string,
  record: AdminArticleRecord,
): Promise<Article | null> {
  const asPublic: PublicArticleRecord = {
    id: record.id,
    slug: record.slug,
    topic: record.topic,
    status: record.status,
    firstPublishedAt: record.firstPublishedAt,
    showsPublished: false,
    version: record.current,
    review: null,
    author: null,
  };
  return articleFromRecord(asPublic, await clubTimezone(clubId));
}

/** مقالات النادي المنشورة الآن: وجهات الروابط الداخلية في فحص النشر. */
export async function publishedArticlesOf(clubId: string): Promise<Article[]> {
  const timeZone = await clubTimezone(clubId);
  const records = await listPublicArticles(getDb(), clubId, "published");
  return records.flatMap((record) => articleFromRecord(record, timeZone) ?? []);
}

export interface PersonOption {
  readonly value: string;
  readonly label: string;
}

/** الأشخاص بصفة مؤلف (للمحرر)، والحسابات المربوطة بمراجعين. */
export async function authorOptions(clubId: string): Promise<PersonOption[]> {
  const people = await listPeople(getDb(), clubId);
  return people
    .filter((person) => person.canAuthor)
    .map((person) => ({ value: person.id, label: person.name.ar }));
}

/** مقال صفحة اللوحة من نادي الموظف، أو 404: معرّف ليس UUID يُعامل غير موجود. */
export async function requireArticle(clubId: string, id: string): Promise<AdminArticle> {
  const article = UUID.test(id) ? await loadAdminArticle(clubId, id) : null;
  if (article === null) {
    notFound();
  }
  return article;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** لغة صفحة التحرير أو المعاينة من الرابط (‎?lang=en‎)، والعربية افتراضيًا. */
export function pageLocale(raw: unknown): "ar" | "en" {
  return raw === "en" ? "en" : "ar";
}
