import { isHealthTopic, type GenerationFailure } from "@masar/domain";
import type { ReferenceInput } from "@masar/db";
import { EDITORIAL_MODEL, MIN_SOURCES } from "@/config/editorial";
import type { ArticleDoc } from "@/content/blog/schema";
import type { Article } from "@/content/blog/types";
import type { StageContext } from "./call";
import { pickCover, type TaggedImage } from "./cover";
import { articleDoc, citationsInRange, sameCitations, withConsultNote } from "./doc";
import { gateProblems } from "./gate";
import { Ledger, PipelineAbort, type LedgerSnapshot } from "./ledger";
import type { ModelClient, PageFetcher } from "./ports";
import { checkReferences } from "./references";
import type { ModelArticle, PlannerOutput } from "./schemas";
import {
  checkSafety,
  duplicateOf,
  edit,
  freshSlug,
  optimise,
  plan,
  research,
  write,
  type ExistingArticle,
  type SiteLink,
  type WriteInput,
} from "./stages";
import type { TopicRecord } from "@masar/db";

/**
 * المنسّق (القرار 130): تسلسل ثابت تتحكم فيه الشيفرة، لا وكيل مفتوح. المخطِّط ← الباحث ← فاحص المراجع
 * (كود) ← الكاتب ← المدقق (مراجعة واحدة ثم توقف) ← السيو ← اللغوي ← الصورة (كود) ← البوابة (كود). خالص:
 * النموذج والجالب والمقالات المنشورة مدخلات، والنتيجة مسودة أو سبب توقف مع الحساب.
 */
export interface PipelineInput {
  readonly client: ModelClient;
  readonly fetcher: PageFetcher;
  readonly topic: TopicRecord;
  readonly existing: readonly ExistingArticle[];
  readonly published: readonly Article[];
  readonly links: readonly SiteLink[];
  readonly media: readonly TaggedImage[];
  readonly includeEnglish: boolean;
  /** ما بقي من سقف الشهر الآن، بالسنت */
  readonly budgetCents: number;
  readonly consultNote: { readonly title: string; readonly text: string };
  readonly now: Date;
  /** اليوم بمنطقة النادي YYYY-MM-DD (تاريخ فتح المراجع) */
  readonly today: string;
  readonly onProgress?: StageContext["onProgress"];
}

export interface GeneratedArticle {
  readonly slug: string;
  readonly doc: ArticleDoc;
  readonly references: readonly ReferenceInput[];
  readonly coverAssetId: string | null;
}

export type PipelineOutcome =
  | { readonly ok: true; readonly article: GeneratedArticle; readonly ledger: LedgerSnapshot }
  | { readonly ok: false; readonly reason: GenerationFailure; readonly ledger: LedgerSnapshot };

interface Sources {
  readonly references: readonly ReferenceInput[];
  readonly claims: readonly string[];
}

async function gatherSources(context: StageContext, input: PipelineInput, brief: PlannerOutput) {
  const candidates = await research(context, brief);
  const checked = await checkReferences(input.fetcher, candidates, input);
  context.ledger.note("references", "ok", { kept: checked.kept.length, dropped: checked.dropped });
  const minimum = isHealthTopic(input.topic.blogTopic) ? MIN_SOURCES.health : MIN_SOURCES.other;
  if (checked.kept.length < minimum) {
    throw new PipelineAbort("insufficient_sources");
  }
  return { references: checked.kept, claims: checked.claims };
}

/** الكاتب ثم المدقق؛ فشل المدقق يعيد الكاتب مرة واحدة بالمشكلات، وفشله الثاني يوقف الدورة. */
async function draftSafely(context: StageContext, write_: WriteInput, sources: Sources, note: PipelineInput["consultNote"]) {
  let draft = await write(context, write_, null);
  for (let attempt = 0; ; attempt += 1) {
    if (!citationsInRange(draft, sources.references.length)) {
      throw new PipelineAbort("invalid_output");
    }
    const verdict = await checkSafety(context, draft, sources.references, sources.claims);
    if (verdict.verdict === "pass") {
      return verdict.consultCallout ? { ...draft, ar: withConsultNote(draft.ar, note) } : draft;
    }
    if (attempt > 0) {
      throw new PipelineAbort("safety_failed");
    }
    draft = await write(context, write_, { draft, issues: verdict.issues });
  }
}

function ensureCitations(before: ModelArticle, after: ModelArticle): ModelArticle {
  if (!sameCitations(before, after)) {
    throw new PipelineAbort("citations_changed");
  }
  return after;
}

async function polishAndGate(
  context: StageContext,
  input: PipelineInput,
  draft: ModelArticle,
  meta: { readonly slug: string; readonly references: readonly ReferenceInput[] },
): Promise<GeneratedArticle> {
  const optimised = ensureCitations(draft, await optimise(context, draft, input.links));
  const cover = pickCover(input.media, { keyword: input.topic.targetKeyword, topic: input.topic.blogTopic });
  context.ledger.note("image", "ok", { kept: cover === null ? 0 : 1 });
  const candidate = (article: ModelArticle) => ({
    slug: meta.slug,
    topic: input.topic.blogTopic,
    doc: articleDoc(article, input.includeEnglish, cover),
    references: meta.references,
    today: input.today,
  });
  const before = gateProblems(candidate(optimised), input.published);
  const edited = ensureCitations(optimised, await edit(context, optimised, before.problems));
  const gate = gateProblems(candidate(edited), input.published);
  context.ledger.note("gate", gate.problems.length === 0 && gate.doc !== null ? "ok" : "failed", {
    dropped: gate.problems.length,
  });
  if (gate.doc === null || gate.problems.length > 0) {
    throw new PipelineAbort("gate_failed");
  }
  return { slug: meta.slug, doc: gate.doc, references: meta.references, coverAssetId: cover?.assetId ?? null };
}

async function stages(context: StageContext, input: PipelineInput): Promise<GeneratedArticle> {
  if (duplicateOf(input.topic, input.existing) !== null) {
    context.ledger.note("planner", "failed");
    throw new PipelineAbort("duplicate_topic");
  }
  const brief = await plan(context, input);
  const taken = new Set(input.existing.map((article) => article.slug));
  const slug = freshSlug(brief.slug, taken, `article-${input.today}`);
  const sources = await gatherSources(context, input, brief);
  const writeInput: WriteInput = { brief, ...sources, links: input.links, includeEnglish: input.includeEnglish };
  const draft = await draftSafely(context, writeInput, sources, input.consultNote);
  return polishAndGate(context, input, draft, { slug, references: sources.references });
}

export async function runPipeline(input: PipelineInput): Promise<PipelineOutcome> {
  const ledger = new Ledger(input.budgetCents);
  const context: StageContext = {
    client: input.client,
    ledger,
    model: EDITORIAL_MODEL,
    ...(input.onProgress === undefined ? {} : { onProgress: input.onProgress }),
  };
  try {
    const article = await stages(context, input);
    return { ok: true, article, ledger: ledger.snapshot() };
  } catch (error) {
    if (error instanceof PipelineAbort) {
      return { ok: false, reason: error.reason, ledger: ledger.snapshot() };
    }
    throw error;
  }
}
