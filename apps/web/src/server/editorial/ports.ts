import type { Effort, ModelStage } from "@/config/editorial";

/**
 * منافذ خط التوليد (القرار 130): النموذج والجالب يُحقنان، فالمنسّق خالص يُختبر بنموذج وجالب وهميين بلا
 * شبكة. الإنتاج: `anthropic-client.ts` و`fetcher.ts`.
 */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export interface SystemBlock {
  readonly text: string;
  /** نقطة تخزين مؤقت بعد هذه الكتلة (البادئة الثابتة) */
  readonly cache: boolean;
}

export interface WebTools {
  readonly allowedDomains: readonly string[];
  readonly maxSearches: number;
  readonly maxFetches: number;
  readonly maxFetchTokens: number;
}

export interface ModelRequest {
  readonly stage: ModelStage;
  readonly system: readonly SystemBlock[];
  /** نص المستخدم: مدخلات المرحلة JSON، بلا بيانات شخصية (يفحصها المنسّق قبل الإرسال) */
  readonly user: string;
  /** مخطط JSON للمخرج (structured outputs) */
  readonly schema: JsonObject;
  readonly effort: Effort;
  readonly maxTokens: number;
  readonly webTools?: WebTools;
}

export interface ModelUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheWriteTokens: number;
  readonly cacheReadTokens: number;
  readonly webSearches: number;
}

export const NO_USAGE: ModelUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  webSearches: 0,
};

export type ModelResult =
  | {
      readonly kind: "ok";
      readonly text: string;
      readonly model: string;
      readonly usage: ModelUsage;
    }
  | {
      /** رفض، أو خرج مقطوع عند max_tokens، أو خطأ واجهة بعد إعادات SDK */
      readonly kind: "refused" | "truncated" | "error";
      readonly model: string;
      readonly usage: ModelUsage;
    };

export interface ModelClient {
  complete(request: ModelRequest): Promise<ModelResult>;
}

export interface FetchedPage {
  readonly status: number;
  /** الرابط النهائي بعد التحويلات */
  readonly url: string;
  readonly contentType: string;
  readonly body: string;
}

/** يجلب صفحة مرجع من خادمنا؛ null عند انقطاع أو مهلة أو تحويل غير مسموح. */
export type PageFetcher = (url: string) => Promise<FetchedPage | null>;
