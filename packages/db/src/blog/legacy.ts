/**
 * حمولة المقالات الثلاث التي كانت بيانات TypeScript في الموقع (القرار 46) ونُقلت إلى القاعدة (القرار
 * 124). ملف بيانات للاستيراد وحده: القاعدة مصدر الحقيقة بعده، ولا يقرؤه الموقع. شكل `doc` يتحقق منه
 * اختبار في الموقع بمخطط zod نفسه (`legacy-articles.test.ts`).
 */
import { readFileSync } from "node:fs";
import { isBlogTopic, type BlogTopic } from "@masar/domain";
import type { Prisma } from "../generated/prisma/client";
import type { ReferenceInput } from "./types";

export interface LegacyArticle {
  readonly slug: string;
  readonly topic: BlogTopic;
  /** يوم آخر تحديث للمسودة كما كان في الكود */
  readonly updatedOn: string;
  readonly doc: Prisma.InputJsonObject & { readonly translations: Prisma.InputJsonObject };
  readonly references: readonly ReferenceInput[];
}

const PAYLOAD_URL = new URL("./legacy-articles.json", import.meta.url);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string") {
    throw new Error(`legacy-articles.json: الحقل ${key} ليس نصًا`);
  }
  return value;
}

function reference(value: unknown): ReferenceInput {
  if (!isRecord(value) || !isRecord(value.publisher) || typeof value.year !== "number") {
    throw new Error("legacy-articles.json: مرجع بلا شكله");
  }
  return {
    url: text(value, "url"),
    title: text(value, "title"),
    publisher: { ar: text(value.publisher, "ar"), en: text(value.publisher, "en") },
    year: value.year,
    lang: value.lang === undefined ? null : text(value, "lang"),
    accessedOn: text(value, "accessedOn"),
    excerpt: "",
  };
}

function article(value: unknown): LegacyArticle {
  if (!isRecord(value) || !isRecord(value.doc) || !isRecord(value.doc.translations)) {
    throw new Error("legacy-articles.json: مقال بلا شكله");
  }
  const { slug, topic, updatedOn, references } = value;
  if (typeof slug !== "string" || !isBlogTopic(topic) || typeof updatedOn !== "string") {
    throw new Error("legacy-articles.json: مقال بلا معرّف أو موضوع أو تاريخ");
  }
  if (!Array.isArray(references)) {
    throw new Error(`legacy-articles.json: ${slug} بلا مراجع`);
  }
  return {
    slug,
    topic,
    updatedOn,
    doc: value.doc as LegacyArticle["doc"],
    references: references.map(reference),
  };
}

/** يقرأ الحمولة ويتحقق من شكلها الخشن؛ ملف تالف يُسقط الاستيراد برسالة. */
export function legacyArticles(): readonly LegacyArticle[] {
  const payload: unknown = JSON.parse(readFileSync(PAYLOAD_URL, "utf8"));
  if (!isRecord(payload) || payload.v !== 1 || !Array.isArray(payload.articles)) {
    throw new Error("legacy-articles.json: إصدار الحمولة غير معروف");
  }
  return payload.articles.map(article);
}
