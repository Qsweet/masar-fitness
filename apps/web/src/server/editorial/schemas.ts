import { z } from "zod";
import type { JsonObject, JsonValue } from "./ports";

/**
 * مخططات مخرجات المراحل (structured outputs): يُرسل شكلها JSON إلى النموذج، ويُفحص الرد بها هنا. ما لا
 * يقبله النموذج من قيود (الأطوال والأعداد) يُحذف من المرسَل ويبقى في الفحص المحلي. الكتل مطابقة لمخطط
 * النسخة في `content/blog/schema.ts`، والفقرة نص بروابط ‎[النص](الوجهة)‎ وإحالات ‎[n]‎ كالمحرر.
 */
const text = z.string().min(1);

export const plannerOutput = z.strictObject({
  verdict: z.enum(["new", "duplicate"]),
  duplicateOf: z.string().nullable(),
  slug: z.string(),
  mainQuestion: text,
  subQuestions: z.array(text),
  audience: text,
  internalLinks: z.array(z.string()),
});
export type PlannerOutput = z.infer<typeof plannerOutput>;

export const researchOutput = z.strictObject({
  references: z.array(
    z.strictObject({
      url: z.string(),
      title: text,
      publisherEn: text,
      publisherAr: text,
      year: z.int(),
      lang: z.enum(["ar", "en"]),
      excerpt: text,
      claim: text,
    }),
  ),
});
export type ResearchOutput = z.infer<typeof researchOutput>;
export type CandidateReference = ResearchOutput["references"][number];

const block = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("paragraph"), text }),
  z.strictObject({ type: z.literal("list"), items: z.array(text).min(1) }),
  z.strictObject({ type: z.literal("steps"), items: z.array(text).min(1) }),
  z.strictObject({
    type: z.literal("table"),
    caption: z.string().nullable(),
    head: z.array(text),
    rows: z.array(z.array(z.string())),
  }),
  z.strictObject({ type: z.literal("note"), title: text, text }),
  z.strictObject({ type: z.literal("quote"), text, cite: z.string().nullable() }),
  z.strictObject({ type: z.literal("faq"), question: text, answer: text }),
  z.strictObject({ type: z.literal("recommendation") }),
]);
export type ModelBlock = z.infer<typeof block>;

const translation = z.strictObject({
  title: text,
  metaTitle: z.string().nullable(),
  description: text,
  summary: text,
  keyTakeaways: z.array(text),
  sections: z.array(z.strictObject({ id: z.string(), heading: text, blocks: z.array(block).min(1) })).min(1),
});
export type ModelTranslation = z.infer<typeof translation>;

export const articleOutput = z.strictObject({ ar: translation, en: translation.nullable() });
export type ModelArticle = z.infer<typeof articleOutput>;

export const SAFETY_ISSUE_KINDS = [
  "unsupported_claim",
  "beyond_source",
  "medical_advice",
  "special_population",
  "price_or_business_rule",
  "invented_person_or_reference",
] as const;

export const safetyOutput = z.strictObject({
  verdict: z.enum(["pass", "fail"]),
  issues: z.array(
    z.strictObject({ sectionId: z.string(), kind: z.enum(SAFETY_ISSUE_KINDS), detail: text }),
  ),
  consultCallout: z.boolean(),
});
export type SafetyOutput = z.infer<typeof safetyOutput>;

/** قيود يرفضها مخطط structured outputs: تُحذف من المرسَل (والفحص المحلي يبقيها). */
const DROPPED_KEYS = new Set([
  "$schema",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "maxItems",
  "pattern",
  "format",
]);

function sanitize(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map(sanitize);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  const entries = Object.entries(value).flatMap(([key, entry]): [string, JsonValue][] => {
    if (DROPPED_KEYS.has(key) || (key === "minItems" && typeof entry === "number" && entry > 1)) {
      return [];
    }
    return [[key === "oneOf" ? "anyOf" : key, sanitize(entry)]];
  });
  const result: JsonObject = Object.fromEntries(entries);
  if (result.type === "object") {
    result.additionalProperties = false;
  }
  return result;
}

function isJsonObject(value: JsonValue): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** مخطط JSON مقبول لـ`output_config.format`. */
export function outputSchema(schema: z.ZodType): JsonObject {
  const raw = JSON.parse(JSON.stringify(z.toJSONSchema(schema))) as JsonValue;
  const clean = sanitize(raw);
  if (!isJsonObject(clean)) {
    throw new Error("output schema must be an object");
  }
  return clean;
}

/** يفحص نص الرد بالمخطط: JSON صالح يطابقه، أو null. */
export function parseOutput<T>(schema: z.ZodType<T>, raw: string): T | null {
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
