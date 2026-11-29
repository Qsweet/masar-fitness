import { DUPLICATE_OVERLAP, wordOverlap, type TopicInput } from "@masar/domain";
import type { ReferenceInput } from "@masar/db";
import { ALLOWED_SOURCE_DOMAINS, RESEARCH_LIMITS } from "@/config/editorial";
import { SLUG_PATTERN } from "@/content/blog/schema";
import { callStage, type StageContext } from "./call";
import { PipelineAbort } from "./ledger";
import { LANGUAGE, PLANNER, RESEARCHER, SAFETY, SEO, WRITER } from "./prompts/v1";
import {
  articleOutput,
  plannerOutput,
  researchOutput,
  safetyOutput,
  type CandidateReference,
  type ModelArticle,
  type PlannerOutput,
  type SafetyOutput,
} from "./schemas";

/**
 * مراحل النموذج (القرار 130). كل مرحلة مدخلها JSON من بيانات عامة فقط: الموضوع، والمقالات القائمة
 * (معرّف وعنوان)، والمسارات الداخلية، والمراجع المفحوصة. لا عميل ولا طلب ولا موظف.
 */
export interface ExistingArticle {
  readonly slug: string;
  readonly title: string;
}

export interface SiteLink {
  readonly path: string;
  readonly title: string;
}

/** فحص التكرار بالكود قبل أي نداء: الكلمة المفتاحية أو الفكرة تشبه عنوان مقال قائم أو معرّفه. */
export function duplicateOf(topic: TopicInput, existing: readonly ExistingArticle[]): string | null {
  const probes = [topic.targetKeyword, topic.titleIdea];
  const match = existing.find((article) =>
    probes.some(
      (probe) =>
        wordOverlap(probe, article.title) >= DUPLICATE_OVERLAP ||
        wordOverlap(probe, article.slug.replaceAll("-", " ")) >= DUPLICATE_OVERLAP,
    ),
  );
  return match?.slug ?? null;
}

const SLUG_MAX = 80;

/** معرّف صالح غير مستعمل: معرّف المخطِّط مطبَّعًا، ثم ‎-2‎ و‎-3‎… */
export function freshSlug(proposed: string, taken: ReadonlySet<string>, fallback: string): string {
  const cleaned = proposed
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/u, "");
  const base = SLUG_PATTERN.test(cleaned) ? cleaned : fallback;
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) {
    slug = `${base}-${String(n)}`;
  }
  return slug;
}

export async function plan(
  context: StageContext,
  input: { topic: TopicInput; existing: readonly ExistingArticle[]; links: readonly SiteLink[] },
): Promise<PlannerOutput> {
  const brief = await callStage(context, {
    stage: "planner",
    instructions: PLANNER,
    payload: {
      topic: { ...input.topic },
      existingArticles: input.existing.map((article) => ({ ...article })),
      internalPaths: input.links.map((link) => link.path),
    },
    schema: plannerOutput,
  });
  if (brief.verdict === "duplicate") {
    throw new PipelineAbort("duplicate_topic");
  }
  return brief;
}

export function research(context: StageContext, brief: PlannerOutput): Promise<CandidateReference[]> {
  return callStage(context, {
    stage: "researcher",
    instructions: RESEARCHER,
    payload: { mainQuestion: brief.mainQuestion, subQuestions: brief.subQuestions, audience: brief.audience },
    schema: researchOutput,
    webTools: {
      allowedDomains: ALLOWED_SOURCE_DOMAINS,
      maxSearches: RESEARCH_LIMITS.searches,
      maxFetches: RESEARCH_LIMITS.fetches,
      maxFetchTokens: RESEARCH_LIMITS.fetchTokens,
    },
  }).then((output) => output.references);
}

function numbered(references: readonly ReferenceInput[], claims: readonly string[]) {
  return references.map((reference, index) => ({
    n: index + 1,
    title: reference.title,
    publisher: reference.publisher.en,
    year: reference.year,
    claim: claims[index] ?? "",
    excerpt: reference.excerpt,
  }));
}

export interface WriteInput {
  readonly brief: PlannerOutput;
  readonly references: readonly ReferenceInput[];
  readonly claims: readonly string[];
  readonly links: readonly SiteLink[];
  readonly includeEnglish: boolean;
}

export function write(
  context: StageContext,
  input: WriteInput,
  revision: { readonly draft: ModelArticle; readonly issues: SafetyOutput["issues"] } | null,
): Promise<ModelArticle> {
  return callStage(context, {
    stage: "writer",
    instructions: WRITER,
    payload: {
      brief: { ...input.brief },
      references: numbered(input.references, input.claims),
      internalPaths: input.links.map((link) => ({ ...link })),
      includeEnglish: input.includeEnglish,
      ...(revision === null
        ? {}
        : { revise: { draft: revision.draft, issues: revision.issues.map((issue) => ({ ...issue })) } }),
    },
    schema: articleOutput,
  });
}

export function checkSafety(
  context: StageContext,
  draft: ModelArticle,
  references: readonly ReferenceInput[],
  claims: readonly string[],
): Promise<SafetyOutput> {
  return callStage(context, {
    stage: "safety",
    instructions: SAFETY,
    payload: { article: draft, references: numbered(references, claims) },
    schema: safetyOutput,
    outcomeOf: (output) => (output.verdict === "pass" ? "ok" : "revise"),
  });
}

export function optimise(
  context: StageContext,
  draft: ModelArticle,
  links: readonly SiteLink[],
): Promise<ModelArticle> {
  return callStage(context, {
    stage: "seo",
    instructions: SEO,
    payload: { article: draft, internalPaths: links.map((link) => ({ ...link })) },
    schema: articleOutput,
  });
}

export function edit(
  context: StageContext,
  draft: ModelArticle,
  problems: readonly string[],
): Promise<ModelArticle> {
  return callStage(context, {
    stage: "language",
    instructions: LANGUAGE,
    payload: { article: draft, lintNotes: [...problems] },
    schema: articleOutput,
  });
}
