import type { z } from "zod";
import type { StageLogEntry } from "@masar/db";
import { STAGE_LIMITS, type ModelStage } from "@/config/editorial";
import { Ledger, PipelineAbort, type LedgerSnapshot } from "./ledger";
import type { JsonValue, ModelClient, ModelRequest, WebTools } from "./ports";
import { containsPersonalData } from "./privacy";
import { BRAND_RULES } from "./prompts/v1";
import { outputSchema, parseOutput } from "./schemas";

/**
 * نداء مرحلة نموذج واحدة (القرار 136): فحص السقف بأسوأ تكلفتها، ثم فحص البيانات الشخصية، ثم النداء،
 * ثم الحساب من `usage` الفعلي، ثم فحص المخرج بالمخطط. أي خلل يوقف الدورة بسبب مسمّى.
 */
export interface StageContext {
  readonly client: ModelClient;
  readonly ledger: Ledger;
  readonly model: string;
  /** يُستدعى بعد حساب كل مرحلة: الدورة تُحدَّث في القاعدة فيراها سقف الشهر فورًا */
  readonly onProgress?: (snapshot: LedgerSnapshot) => Promise<void>;
}

export interface StageCall<T> {
  readonly stage: ModelStage;
  readonly instructions: string;
  readonly payload: JsonValue;
  readonly schema: z.ZodType<T>;
  readonly webTools?: WebTools;
  /** نتيجة السجل من المخرج (المدقق: «revise» عند الفشل) */
  readonly outcomeOf?: (value: T) => StageLogEntry["outcome"];
}

function requestOf<T>(context: StageContext, call: StageCall<T>): ModelRequest {
  const limits = STAGE_LIMITS[call.stage];
  return {
    stage: call.stage,
    system: [
      { text: BRAND_RULES, cache: true },
      { text: call.instructions, cache: false },
    ],
    user: JSON.stringify(call.payload),
    schema: outputSchema(call.schema),
    effort: limits.effort,
    maxTokens: limits.maxTokens,
    ...(call.webTools === undefined ? {} : { webTools: call.webTools }),
  };
}

export async function callStage<T>(context: StageContext, call: StageCall<T>): Promise<T> {
  context.ledger.assertAffordable(call.stage, context.model);
  const request = requestOf(context, call);
  if (containsPersonalData(`${request.system.map((block) => block.text).join("\n")}\n${request.user}`)) {
    throw new PipelineAbort("personal_data");
  }
  const result = await context.client.complete(request);
  if (result.kind !== "ok") {
    context.ledger.charge(call.stage, result.model, result.usage, "failed");
    await context.onProgress?.(context.ledger.snapshot());
    throw new PipelineAbort(
      result.kind === "refused" ? "model_refused" : result.kind === "error" ? "model_error" : "invalid_output",
    );
  }
  const value = parseOutput(call.schema, result.text);
  const outcome = value === null ? "failed" : (call.outcomeOf?.(value) ?? "ok");
  context.ledger.charge(call.stage, result.model, result.usage, outcome);
  await context.onProgress?.(context.ledger.snapshot());
  if (value === null) {
    throw new PipelineAbort("invalid_output");
  }
  return value;
}
