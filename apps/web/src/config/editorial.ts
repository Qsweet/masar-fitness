/**
 * إعداد خط توليد المقالات (القرارات 130–137): النموذج وجهده لكل مرحلة، والأسعار، والنطاقات المسموحة
 * للباحث، وحدود المراجع. مكان واحد يُعدَّل فيه كل رقم، بأمر المالك.
 */

/** النموذج لكل المراحل (مهارة claude-api: الافتراضي الموصى به). */
export const EDITORIAL_MODEL = "claude-opus-5-5";
/** نسخة المطالبات في `server/editorial/prompts/`: تُسجَّل في كل دورة. */
export const PROMPT_VERSION = "v1";

/**
 * الأسعار بسنتات الدولار لكل مليون رمز. المصدر: https://platform.claude.com/docs/en/about-claude/pricing
 * (قُرئت 2026-11-29). كتابة التخزين المؤقت 5 دقائق = 1.25× الدخل، والقراءة منه حسب الجدول. النموذج
 * الاحتياطي عند الرفض (`fallbacks: "default"`) قد يخدم الطلب فتُحسب أسعاره؛ نموذج غير مدرج يُحسب بأغلى
 * سعر هنا، فلا يقل الإنفاق المحسوب عن الحقيقي.
 */
export interface ModelPrice {
  readonly input: number;
  readonly output: number;
  readonly cacheWrite: number;
  readonly cacheRead: number;
}

export const MODEL_PRICES_CENTS_PER_MTOK: Readonly<Record<string, ModelPrice>> = {
  "claude-opus-5-5": { input: 400, output: 2000, cacheWrite: 500, cacheRead: 20 },
  "claude-opus-5": { input: 500, output: 2500, cacheWrite: 625, cacheRead: 50 },
  "claude-opus-4-8": { input: 500, output: 2500, cacheWrite: 625, cacheRead: 50 },
  "claude-sonnet-5-5": { input: 200, output: 1000, cacheWrite: 250, cacheRead: 10 },
  "claude-sonnet-5": { input: 200, output: 1000, cacheWrite: 250, cacheRead: 20 },
};

/** أغلى سعر في الصفحة نفسها (Claude Fable 5.1): لنموذج احتياطي غير مدرج. */
export const UNKNOWN_MODEL_PRICE: ModelPrice = {
  input: 1000,
  output: 5000,
  cacheWrite: 1250,
  cacheRead: 100,
};

/** البحث الخادمي: 10 دولارات لكل ألف بحث = سنت لكل بحث. الجلب بلا رسوم إضافية (رموزه دخل). */
export const WEB_SEARCH_CENTS = 1;

export type Effort = "low" | "medium" | "high";

export const MODEL_STAGES = ["planner", "researcher", "writer", "safety", "seo", "language"] as const;
export type ModelStage = (typeof MODEL_STAGES)[number];

/**
 * لكل مرحلة: الجهد (`high` للباحث والمدقق، `medium` لغيرهما: افتراض هذا النموذج `medium` فيُكتب صراحةً)،
 * وسقف الخرج، وأسوأ دخل متوقع. السقف الشهري يُفحص قبل كل مرحلة بأسوأ تكلفتها: الدخل الأسوأ والخرج كله.
 */
export interface StageLimits {
  readonly effort: Effort;
  readonly maxTokens: number;
  readonly worstInputTokens: number;
}

export const STAGE_LIMITS: Readonly<Record<ModelStage, StageLimits>> = {
  planner: { effort: "medium", maxTokens: 8_000, worstInputTokens: 20_000 },
  researcher: { effort: "high", maxTokens: 16_000, worstInputTokens: 220_000 },
  writer: { effort: "medium", maxTokens: 32_000, worstInputTokens: 40_000 },
  safety: { effort: "high", maxTokens: 16_000, worstInputTokens: 60_000 },
  seo: { effort: "medium", maxTokens: 32_000, worstInputTokens: 50_000 },
  language: { effort: "medium", maxTokens: 32_000, worstInputTokens: 50_000 },
};

/** حدود الباحث: عدد البحث والجلب، وأقصى رموز لكل صفحة مجلوبة. */
export const RESEARCH_LIMITS = { searches: 6, fetches: 8, fetchTokens: 20_000 } as const;

/**
 * النطاقات المسموحة للباحث ولفاحص المراجع (وما تحتها من نطاقات فرعية): جهات صحية رسمية ومرجعية.
 * إضافة نطاق قرار للمالك يُسجَّل في DECISIONS.
 */
export const ALLOWED_SOURCE_DOMAINS: readonly string[] = [
  "who.int",
  "nih.gov",
  "ncbi.nlm.nih.gov",
  "pubmed.ncbi.nlm.nih.gov",
  "cdc.gov",
  "nhs.uk",
  "mayoclinic.org",
  "acsm.org",
  "moh.gov.sa",
  "sfda.gov.sa",
  "cochranelibrary.com",
  "health.gov",
];

/** مراجع مفحوصة آليًا على الأقل: الموضوعات الصحية اثنان، وغيرها واحد (شرط النشر نفسه). */
export const MIN_SOURCES = { health: 2, other: 1 } as const;
/** أقصى مراجع تُحفظ للمسودة: ما زاد عنها يُهمل بعد الفحص. */
export const MAX_SOURCES = 8;

/** دورة «جارية» أقدم من هذا تُعد ميتة (عملية انقطعت) وتُغلق عند البدء التالي. */
export const RUN_STALE_AFTER_MS = 2 * 60 * 60 * 1000;
/** «قريب من السقف» في اللوحة: الباقي أقل من أسوأ تكلفة دورة كاملة تقريبًا. */
export const NEAR_CAP_CENTS = 1_000;

/** جلب صفحة مرجع: مهلة، وحد للحجم، وتحويلات. */
export const FETCH_LIMITS = { timeoutMs: 15_000, maxBytes: 3_000_000, maxRedirects: 3 } as const;
