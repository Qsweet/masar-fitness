/**
 * شكل مقال في ملفات الاستيراد (`legacy-articles.json` و`launch/*.json`): فحص خشن يُسقط الاستيراد برسالة
 * تسمّي الملف. شكل `doc` يتحقق منه اختبار في الموقع بمخطط zod نفسه.
 */
import { isBlogTopic, type BlogTopic } from "@masar/domain";
import type { Prisma } from "../generated/prisma/client";
import type { ReferenceInput } from "./types";

export interface ImportArticle {
  readonly slug: string;
  readonly topic: BlogTopic;
  /** يوم كتابة المسودة أو آخر تحديث لها */
  readonly updatedOn: string;
  readonly doc: Prisma.InputJsonObject & { readonly translations: Prisma.InputJsonObject };
  readonly references: readonly ReferenceInput[];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(file: string, record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string") {
    throw new Error(`${file}: الحقل ${key} ليس نصًا`);
  }
  return value;
}

function reference(file: string, value: unknown): ReferenceInput {
  if (!isRecord(value) || !isRecord(value.publisher) || typeof value.year !== "number") {
    throw new Error(`${file}: مرجع بلا شكله`);
  }
  return {
    url: text(file, value, "url"),
    title: text(file, value, "title"),
    publisher: { ar: text(file, value.publisher, "ar"), en: text(file, value.publisher, "en") },
    year: value.year,
    lang: value.lang === undefined ? null : text(file, value, "lang"),
    accessedOn: text(file, value, "accessedOn"),
    excerpt: value.excerpt === undefined ? "" : text(file, value, "excerpt"),
  };
}

export function articlePayload(file: string, value: unknown): ImportArticle {
  if (!isRecord(value) || !isRecord(value.doc) || !isRecord(value.doc.translations)) {
    throw new Error(`${file}: مقال بلا شكله`);
  }
  const { slug, topic, updatedOn, references } = value;
  if (typeof slug !== "string" || !isBlogTopic(topic) || typeof updatedOn !== "string") {
    throw new Error(`${file}: مقال بلا معرّف أو موضوع أو تاريخ`);
  }
  if (!Array.isArray(references)) {
    throw new Error(`${file}: ${slug} بلا مراجع`);
  }
  return {
    slug,
    topic,
    updatedOn,
    doc: value.doc as ImportArticle["doc"],
    references: references.map((item) => reference(file, item)),
  };
}
