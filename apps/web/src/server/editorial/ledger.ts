import type { GenerationFailure } from "@masar/domain";
import type { StageLogEntry } from "@masar/db";
import {
  MODEL_PRICES_CENTS_PER_MTOK,
  STAGE_LIMITS,
  UNKNOWN_MODEL_PRICE,
  WEB_SEARCH_CENTS,
  RESEARCH_LIMITS,
  type ModelPrice,
  type ModelStage,
} from "@/config/editorial";
import type { ModelUsage } from "./ports";

/**
 * حساب الدورة (القرار 136): التكلفة بسنتات صحيحة من `usage` الفعلي × جدول الأسعار، مقرّبة للأعلى لكل
 * مرحلة (لا يقل المحسوب عن الحقيقي)، والسقف قبل كل مرحلة بأسوأ تكلفتها، وسجل مراحل بلا نصوص.
 */
const TOKENS_PER_MTOK = 1_000_000;

export function priceOf(model: string): ModelPrice {
  return MODEL_PRICES_CENTS_PER_MTOK[model] ?? UNKNOWN_MODEL_PRICE;
}

/** تكلفة رد واحد بالسنت: الأجزاء بأجزاء المليون من السنت جمعًا صحيحًا، ثم تقريب واحد للأعلى. */
export function usageCents(usage: ModelUsage, model: string): number {
  const price = priceOf(model);
  const microCents =
    usage.inputTokens * price.input +
    usage.outputTokens * price.output +
    usage.cacheWriteTokens * price.cacheWrite +
    usage.cacheReadTokens * price.cacheRead;
  return Math.ceil(microCents / TOKENS_PER_MTOK) + usage.webSearches * WEB_SEARCH_CENTS;
}

/** أسوأ تكلفة لمرحلة قبل إرسالها: الدخل الأسوأ والخرج كله، وكل البحث المسموح للباحث. */
export function worstStageCents(stage: ModelStage, model: string): number {
  const limits = STAGE_LIMITS[stage];
  return usageCents(
    {
      inputTokens: limits.worstInputTokens,
      outputTokens: limits.maxTokens,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      webSearches: stage === "researcher" ? RESEARCH_LIMITS.searches : 0,
    },
    model,
  );
}

/** توقف الدورة بسبب مسمّى: يُرمى داخل المنسّق ويُلتقط مرة واحدة في أعلاه. */
export class PipelineAbort extends Error {
  readonly reason: GenerationFailure;

  constructor(reason: GenerationFailure) {
    super(reason);
    this.name = "PipelineAbort";
    this.reason = reason;
  }
}

export interface LedgerSnapshot {
  readonly costCents: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly stageLog: readonly StageLogEntry[];
}

export class Ledger {
  readonly #budgetCents: number;
  #cost = 0;
  #input = 0;
  #output = 0;
  readonly #log: StageLogEntry[] = [];

  /** @param budgetCents ما بقي من سقف الشهر عند بدء الدورة */
  constructor(budgetCents: number) {
    this.#budgetCents = budgetCents;
  }

  /** يرفض المرحلة إن كانت أسوأ تكلفتها تتجاوز ما بقي. */
  assertAffordable(stage: ModelStage, model: string): void {
    if (this.#cost + worstStageCents(stage, model) > this.#budgetCents) {
      throw new PipelineAbort("budget_exhausted");
    }
  }

  charge(stage: ModelStage, model: string, usage: ModelUsage, outcome: StageLogEntry["outcome"]) {
    const costCents = usageCents(usage, model);
    this.#cost += costCents;
    this.#input += usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
    this.#output += usage.outputTokens;
    this.#log.push({
      stage,
      outcome,
      model,
      inputTokens: usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens,
      outputTokens: usage.outputTokens,
      costCents,
    });
  }

  /** مرحلة كود (فحص المراجع، الصورة، البوابة): أعداد بلا تكلفة. */
  note(stage: string, outcome: StageLogEntry["outcome"], counts: { kept?: number; dropped?: number } = {}) {
    this.#log.push({ stage, outcome, model: null, inputTokens: 0, outputTokens: 0, costCents: 0, ...counts });
  }

  snapshot(): LedgerSnapshot {
    return {
      costCents: this.#cost,
      inputTokens: this.#input,
      outputTokens: this.#output,
      stageLog: [...this.#log],
    };
  }
}
