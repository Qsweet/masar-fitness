import type { BlogTopic } from "@masar/domain";
import type { ReferenceInput } from "@masar/db";
import { articleDocSchema, type ArticleDoc } from "@/content/blog/schema";
import type { Article } from "@/content/blog/types";
import { sourcesFor } from "@/content/blog/from-record";
import { articleContentProblems } from "../admin/blog/publish-check";

/**
 * البوابة النهائية (كود، القرار 130): مخطط النسخة نفسه (zod)، ثم فحص المحتوى نفسه الذي يمنع النشر
 * (`articleContentProblems`: الشكل والخلاصة والمراجع والروابط الداخلية وتدقيق النصوص). أي مشكلة ⇒
 * لا مسودة.
 */
export interface GateCandidate {
  readonly slug: string;
  readonly topic: BlogTopic;
  readonly doc: unknown;
  readonly references: readonly ReferenceInput[];
  readonly today: string;
}

function articleOf(candidate: GateCandidate, doc: ArticleDoc): Article {
  const records = candidate.references.map((reference, index) => ({
    ...reference,
    id: String(index),
    position: index + 1,
    verifiedAt: null,
    verifiedBy: null,
  }));
  const entries = (["ar", "en"] as const).flatMap((locale) => {
    const translation = doc.translations[locale];
    return translation === undefined ? [] : [[locale, { ...translation, sources: sourcesFor(locale, records) }] as const];
  });
  return {
    slug: candidate.slug,
    topic: candidate.topic,
    status: "draft",
    updatedAt: candidate.today,
    translations: Object.fromEntries(entries),
  };
}

export function gateProblems(
  candidate: GateCandidate,
  published: readonly Article[],
): { readonly doc: ArticleDoc | null; readonly problems: readonly string[] } {
  const parsed = articleDocSchema.safeParse(candidate.doc);
  if (!parsed.success) {
    return {
      doc: null,
      problems: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }
  return { doc: parsed.data, problems: articleContentProblems(articleOf(candidate, parsed.data), published) };
}
